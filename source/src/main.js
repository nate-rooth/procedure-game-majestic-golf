// ============================================================================
// renderer, camera and input
// ============================================================================
const $ = (id) => document.getElementById(id);
const canvas = $('c'), info = $('i'), body = document.body;
body.className = 'l'; // (a hosted viewer supplies its own <body>)
// a phone held upright gets the page turned on its side (see template.html)
const rot = matchMedia('(orientation:portrait) and (pointer:coarse)');
// loading bar: each stage glides it to `to` (the share done) over ~`ms` on the compositor, so it moves while this
// thread is busy
let loaded = 0, dead; // dead: the graphics device was lost
const say = (m, to, ms) => {
  if (!dead) $('s').textContent = m;
  const a = $('b').animate({ transform: [`scaleX(${loaded})`, `scaleX(${to})`] }, { duration: ms, fill: 'forwards', easing: 'cubic-bezier(.3,.5,.5,1)' });
  loaded = to;
  // go on once the animation runs: one not started before the thread gets busy stays stuck (timer: hidden tabs)
  return new Promise((r) => { a.ready.then(() => setTimeout(r)); setTimeout(r, document.hidden ? 0 : 1e3); });
};
const fail = (m) => { throw new Error(m, { cause: 1 }); }; // cause marks a message that is shown as it is
if (!navigator.gpu) fail('This scene needs WebGPU. Try a current Chrome or Edge.');
const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
if (!adapter) fail('No WebGPU adapter found.');
$('w').hidden = !!navigator.userAgentData || mob; // only Chromium-based browsers have it
const hasTS = adapter.features.has('timestamp-query') && !QS.has('nots');
const device = await adapter.requestDevice({ requiredFeatures: hasTS ? ['timestamp-query'] : [] });
// a phone has no console to look at: the first graphics error is also put on the screen
let gpuErr = 0;
device.addEventListener('uncapturederror', (e) => { console.error('GPU: ' + e.error.message); if (!gpuErr++) info.textContent = 'Graphics error: ' + e.error.message.slice(0, 260); });
// out of memory or a GPU timeout: reload a level lower, or on Low say what happened
const reload = (lv) => restart(SEEDS, lv);
device.lost.then((l) => {
  if (l.reason === 'destroyed') return; // the page is closing
  console.error('GPU device lost: ' + l.message);
  if (LV < 2) reload(LV + 1);
  dead = body.className = 'l e'; $('s').textContent = 'The graphics device was lost. Reload the page to try again.';
});
const ctx = canvas.getContext('webgpu'), FMT = navigator.gpu.getPreferredCanvasFormat();
const Q = device.queue, HDR = 'rgba16float', DEPTH = 'depth32float';
const TU = GPUTextureUsage, BU = GPUBufferUsage, SS = GPUShaderStage;

const mod = (code) => device.createShaderModule({ code });
const buf = (data, usage) => { const b = device.createBuffer({ size: max(16, (data.byteLength + 3) & ~3), usage: usage | BU.COPY_DST }); Q.writeBuffer(b, 0, data.buffer || data, data.byteOffset || 0, data.byteLength); return b; };
const tex = (w, h, format, usage, o = {}) => device.createTexture({ size: [w, h], format, usage, mipLevelCount: o.mips || 1, sampleCount: o.samples || 1 });

// ---------------------------------------------------------------- static resources
const sRep = device.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: LV > 1 ? 1 : 8 });
const sClamp = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
const sCmp = device.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });
const tShadow = tex(SHADOW, SHADOW, DEPTH, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING);
const tDummy = tex(1, 1, DEPTH, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING);
const tDetail = tex(1024, 1024, 'rgba8unorm', TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING, { mips: 11 });
const tMap = tex(512, 512, 'rgba8unorm', TU.TEXTURE_BINDING | TU.COPY_DST);
const tCourse = tex(1024, 1024, 'rgba16float', TU.TEXTURE_BINDING | TU.COPY_DST);

// uniforms (floats): 0 view-projection, 16 shadow matrix, 32 camera + time, 36 right, 40 up, 44 forward (w: tan half
// fov x, y, near), 48 sun, 52 resolution, 56 exposure / shafts / detail / warmth of the light, 60 mist level / density / sky seed, 64 wind,
// 68 the cup (x, z) and the way the hole runs, 72 the ball, 76 the course's weather
const UBN = 88, UB = new Float32Array(UBN), UBS = new Float32Array(UBN);
const ubo = device.createBuffer({ size: UBN * 4, usage: BU.UNIFORM | BU.COPY_DST }), uboS = device.createBuffer({ size: UBN * 4, usage: BU.UNIFORM | BU.COPY_DST });

const VF = SS.VERTEX | SS.FRAGMENT;
const bgl0 = device.createBindGroupLayout({ entries: [
  { binding: 0, visibility: VF, buffer: {} },
  { binding: 1, visibility: VF, sampler: {} }, { binding: 2, visibility: VF, sampler: {} }, { binding: 3, visibility: VF, sampler: { type: 'comparison' } },
  { binding: 4, visibility: VF, texture: { sampleType: 'depth' } },
  { binding: 5, visibility: VF, texture: {} }, { binding: 6, visibility: VF, texture: {} }, { binding: 7, visibility: VF, texture: {} }] });
const mkBG0 = (u, sh) => device.createBindGroup({ layout: bgl0, entries: [
  { binding: 0, resource: { buffer: u } }, { binding: 1, resource: sRep }, { binding: 2, resource: sClamp }, { binding: 3, resource: sCmp },
  { binding: 4, resource: sh.createView() }, { binding: 5, resource: tDetail.createView() }, { binding: 6, resource: tMap.createView() }, { binding: 7, resource: tCourse.createView() }] });
const bg0 = mkBG0(ubo, tShadow), bg0s = mkBG0(uboS, tDummy);
const pl0 = device.createPipelineLayout({ bindGroupLayouts: [bgl0] });

const bglBlit = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: SS.FRAGMENT, texture: {} }, { binding: 1, visibility: SS.FRAGMENT, sampler: {} }] });
const plBlit = device.createPipelineLayout({ bindGroupLayouts: [bglBlit] });
const mBlit = mod(W_BLIT);
const blitPipe = (entry, format, add) => device.createRenderPipeline({ layout: plBlit, vertex: { module: mBlit, entryPoint: 'vs' },
  fragment: { module: mBlit, entryPoint: entry, targets: [{ format, blend: add ? { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } } : undefined }] } });
const pMip8 = blitPipe('fsMip', 'rgba8unorm'), pDown0 = blitPipe('fsDown0', HDR), pDown = blitPipe('fsDown', HDR), pUp = blitPipe('fsUp', HDR, true);
const blitBG = (view) => device.createBindGroup({ layout: bglBlit, entries: [{ binding: 0, resource: view }, { binding: 1, resource: sClamp }] });
const colorAtt = (view, clear) => ({ view, loadOp: clear ? 'clear' : 'load', storeOp: 'store', clearValue: [0, 0, 0, 0] });

// vertex layouts
const A = (shaderLocation, offset, format) => ({ shaderLocation, offset, format });
const vbSolid = { arrayStride: 16, attributes: [A(0, 0, 'float32x3'), A(1, 12, 'snorm8x4')] };
const vbCard = { arrayStride: 20, attributes: [A(0, 0, 'float32x3'), A(1, 12, 'snorm8x4'), A(2, 16, 'unorm8x4')] };
const ibInst = (l) => ({ arrayStride: 48, stepMode: 'instance', attributes: [A(l, 0, 'float32x4'), A(l + 1, 16, 'float32x4'), A(l + 2, 32, 'float32x4')] });
const ibMote = { arrayStride: 16, stepMode: 'instance', attributes: [A(0, 0, 'float32x4')] };
const vbLine = { arrayStride: 28, attributes: [A(0, 0, 'float32x3'), A(1, 12, 'float32x4')] };
const vbBird = { arrayStride: 12, attributes: [A(0, 0, 'float32x3')] };
const ibBird = { arrayStride: 32, stepMode: 'instance', attributes: [A(1, 0, 'float32x4'), A(2, 16, 'float32x4')] };

const scenePipe = (m, vsE, fsE, buffers, o = {}) => device.createRenderPipeline({ layout: o.layout || pl0,
  vertex: { module: m, entryPoint: vsE, buffers },
  fragment: { module: m, entryPoint: fsE, targets: [{ format: HDR, blend: o.blend }] },
  primitive: { topology: o.strip ? 'triangle-strip' : 'triangle-list', cullMode: o.cull || 'none' },
  depthStencil: { format: DEPTH, depthWriteEnabled: !o.blend, depthCompare: 'greater' }, multisample: { count: AA, alphaToCoverageEnabled: !!o.a2c && AA > 1 } });
const shadowPipe = (m, vsE, buffers, fsE) => device.createRenderPipeline({ layout: pl0,
  vertex: { module: m, entryPoint: vsE, buffers }, fragment: fsE ? { module: m, entryPoint: fsE, targets: [] } : undefined,
  primitive: { topology: 'triangle-list', cullMode: 'none' },
  depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 1.5 } });

await say('Compiling shaders…', 0.05, 300);
const mTerr = mod(W_TERR), mSolid = mod(W_SOLID), mCard = mod(W_CARD), mSky = mod(W_SKY), mWater = mod(W_WATER), mSpr = mod(W_SPR), mGolf = mod(W_GOLF);
const ADD = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
const OVER = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
const pTerrain = scenePipe(mTerr, 'vs', 'fs', [vbSolid], { cull: 'back' });
const pSolid = scenePipe(mSolid, 'vs', 'fs', [vbSolid, ibInst(2)]);
const pCard = scenePipe(mCard, 'vs', 'fs', [vbCard, ibInst(3)], { a2c: 1 });
const pSky = scenePipe(mSky, 'vs', 'fs', [], { strip: true });
const pWater = scenePipe(mWater, 'vs', 'fs', [], { strip: true, blend: OVER });
const pMote = scenePipe(mSpr, 'vsMote', 'fsMote', [ibMote], { strip: true, blend: ADD });
const pRain = scenePipe(mSpr, 'vsRain', 'fsRain', [ibMote], { strip: true, blend: ADD });
const pBall = scenePipe(mGolf, 'vsBall', 'fsBall', [ibMote], { strip: true });
const pLine = scenePipe(mGolf, 'vsLine', 'fsLine', [vbLine], { blend: OVER });
const pBird = scenePipe(mGolf, 'vsBird', 'fsBird', [vbBird, ibBird]);
const pTerrSh = shadowPipe(mTerr, 'vs', [vbSolid]), pSolidSh = shadowPipe(mSolid, 'vs', [vbSolid, ibInst(2)]), pCardSh = shadowPipe(mCard, 'vs', [vbCard, ibInst(3)], 'fsS');

const mRays = mod(W_RAYS), mPost = mod(W_POST), mRB = mod(W_RBLUR);
const pRB = device.createRenderPipeline({ layout: 'auto', vertex: { module: mRB, entryPoint: 'vs' }, fragment: { module: mRB, entryPoint: 'fs', targets: [{ format: HDR }] } });
const pRays = device.createRenderPipeline({ layout: 'auto', vertex: { module: mRays, entryPoint: 'vs' }, fragment: { module: mRays, entryPoint: 'fs', targets: [{ format: HDR }] } });
const pPost = device.createRenderPipeline({ layout: 'auto', vertex: { module: mPost, entryPoint: 'vs' }, fragment: { module: mPost, entryPoint: 'fs', targets: [{ format: FMT }] } });

// ---------------------------------------------------------------- what every hole shares
await say('Growing the trees…', 0.25, 1500);
// marks a load in progress (quality.js); leaving the page before it ends is not a crash
keep('majesticgolfLoad', 1);
addEventListener('pagehide', () => keep('majesticgolfLoad', ''));
// The models of the course being played: grown when a course is chosen, packed into one vertex and one index buffer
// per kind. MS / MC[model * 3 + level] = index count, first index, base vertex; MB = each model's bounding sphere
// (centre height and radius), for culling
let MDL, NM = 0, MS, MC, MB, dynN, vbMesh, ibMesh, vbCards, ibCards;
function packModels() {
  for (const b of [vbMesh, ibMesh, vbCards, ibCards]) if (b) b.destroy();
  MDL = makeModels();
  NM = MODELS.length; MS = new Uint32Array(NM * 9); MC = new Uint32Array(NM * 9); MB = new Float32Array(NM * 2); dynN = new Uint32Array(NM * 3);
  const packMeshes = (key, stride, R) => {
    let nV = 0, nI = 0;
    for (const md of MODELS) for (const m of md[key]) { nV += m.nv; nI += m.ib.length; }
    const allV = new Uint8Array(nV * stride), allI = new Uint32Array(nI);
    nV = nI = 0;
    MODELS.forEach((md, k) => md[key].forEach((m, l) => { R[(k * 3 + l) * 3] = m.ib.length; R[(k * 3 + l) * 3 + 1] = nI; R[(k * 3 + l) * 3 + 2] = nV; allV.set(new Uint8Array(m.vb), nV * stride); allI.set(m.ib, nI); nV += m.nv; nI += m.ib.length; }));
    return [buf(allV, BU.VERTEX), buf(allI, BU.INDEX)];
  };
  [vbMesh, ibMesh] = packMeshes('solid', 16, MS); [vbCards, ibCards] = packMeshes('cards', 20, MC);
  MODELS.forEach((md, k) => { MB[k * 2] = md.h * 0.5; MB[k * 2 + 1] = hypot(md.h * 0.5, md.cr) * 1.05; md.solid = md.cards = 0; });
}
// the course the last visit was on (or ?course=1..)
{ let c = 0; try { c = +localStorage.majesticgolfCourse | 0; } catch {} if (QS.has('course')) c = (+QS.get('course') | 0) - 1; setCourse(clamp(c, 0, COURSES.length - 1)); }
packModels();
// the ground: the same grid for every hole, refilled with each one's heights
const NTI = (GN - 1) * (GN - 1) * 6;
const vbTerrain = device.createBuffer({ size: GN * GN * 16, usage: BU.VERTEX | BU.COPY_DST }), ibTerrain = device.createBuffer({ size: NTI * 4, usage: BU.INDEX | BU.COPY_DST });
const TSTART = new Uint32Array(CELLS * CELLS + 1); for (let c = 0; c <= CELLS * CELLS; c++) TSTART[c] = c * ((GN - 1) / CELLS) ** 2;
const motes = new Float32Array(2200 * 4); for (let i = 0; i < motes.length; i++) motes[i] = rnd();
const ibMotes = buf(motes, BU.VERTEX), nMote = motes.length / 4;
{ // the detail texture and its mips
  const m = mod(W_DETAIL), p = device.createRenderPipeline({ layout: 'auto', vertex: { module: m, entryPoint: 'vs' }, fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] } });
  const e = device.createCommandEncoder();
  let r = e.beginRenderPass({ colorAttachments: [colorAtt(tDetail.createView({ baseMipLevel: 0, mipLevelCount: 1 }), true)] });
  r.setPipeline(p); r.draw(3); r.end();
  for (let i = 1; i < 11; i++) {
    r = e.beginRenderPass({ colorAttachments: [colorAtt(tDetail.createView({ baseMipLevel: i, mipLevelCount: 1 }), true)] });
    r.setPipeline(pMip8); r.setBindGroup(0, blitBG(tDetail.createView({ baseMipLevel: i - 1, mipLevelCount: 1 }))); r.draw(3); r.end();
  }
  Q.submit([e.finish()]);
}
const BIRDS = makeBirds(), BEASTS = makeBeasts();
const isBeast = (k) => MODELS[k].name === 'deer' || MODELS[k].name === 'peacock';   // (they move: no baked shadow for them)

// ---------------------------------------------------------------- what each hole has to itself
// T: its terrain, Wd: its plants, BD: its trees (instance records), SUN: where its sun stands
let T, Wd, TLO, THI, BD, NB = 0, MST, ibBig, DYN, ibDyn, SUNEL = 0.2, SUNX = 1;
const SUN = [1, 0, 0];
const coverAt = (x, z) => Wd.cover[clamp(((x + HW) / (2 * HW) * 512) | 0, 0, 511) + 512 * clamp(((z + HW) / (2 * HW) * 512) | 0, 0, 511)];
const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth'];
// Lights the hole that is built for the time of day and the weather chosen: where the sun stands, how warm and how
// strong it is, the cloud, the haze and the wind, and the shadows baked for that sun. Called when a hole is built,
// and again whenever the time or the weather is changed in the menu.
function relight() {
  // the sun, and the box around the island as it sees it: R across; sea bed to treetops (-4 .. 40 m) up and along the light
  const sn = sunAt(dayOf(HN)); SUNEL = sn[1]; SUN[0] = cos(sn[0]) * cos(SUNEL); SUN[1] = sin(SUNEL); SUN[2] = sin(sn[0]) * cos(SUNEL);
  // the higher the sun, the cooler the light, and the more the eye closes against it
  UB[59] = UBS[59] = sn[2]; SUNX = mix(0.62, 1, sn[2]) * (1 + 0.12 * FOUL);
  {
    const L = SUN, nn = hypot(L[0], L[2]), lr = [L[2] / nn, 0, -L[0] / nn];
    const lu = [L[1] * lr[2] - L[2] * lr[1], L[2] * lr[0] - L[0] * lr[2], L[0] * lr[1] - L[1] * lr[0]];
    // (inland the top of the box is above the trees on the highest ground)
    let YT = 40; if (HO.land) { YT = 0; for (const v of T.hi) YT = max(YT, v); YT += 28; }
    const R = 258, se = sin(SUNEL), ce = cos(SUNEL), u0 = -4 * ce - R * se, u1 = YT * ce + R * se, c2 = (u0 + u1) / 2, R2 = (u1 - u0) / 2, d0 = -R * ce - 4 * se - 2, d1 = R * ce + YT * se + 2, m = UBS;
    m[0] = lr[0] / R; m[4] = 0; m[8] = lr[2] / R; m[12] = 0;
    m[1] = lu[0] / R2; m[5] = lu[1] / R2; m[9] = lu[2] / R2; m[13] = -c2 / R2;
    m[2] = -L[0] / (d1 - d0); m[6] = -L[1] / (d1 - d0); m[10] = -L[2] / (d1 - d0); m[14] = d1 / (d1 - d0);
    m[3] = 0; m[7] = 0; m[11] = 0; m[15] = 1;
    for (let i = 0; i < 16; i++) { UBS[16 + i] = m[i]; UB[16 + i] = m[i]; }
    for (let i = 0; i < 3; i++) { UB[48 + i] = UBS[48 + i] = SUN[i]; }
    // the breeze; a little mist over the marsh; the cup and the way the hole runs (for the mowing stripes)
    UB[64] = UBS[64] = HO.wind[0]; UB[65] = UBS[65] = HO.wind[1]; UB[66] = UBS[66] = 1 + 0.7 * FOUL;
    UB[60] = SEA + 0.6; UB[61] = (TH.haze || 1) + 2 * FOUL; UB[62] = ihash(1, 2, 3) * 60;   // (haze: how thick the air is)
    UB[68] = PIN[0]; UB[69] = PIN[1]; UB[70] = HDX; UB[71] = HDZ; UB[73] = -100;
    // the course's own weather, or in foul weather: all cloud, grey light, rain (as much as the course gets), wet ground
    { const rain = FOUL * (TH.rain === undefined ? 1 : TH.rain), W = [mix(TH.th[0], 1.35, FOUL), mix(TH.th[1], 0.9, FOUL), TH.th[2], TH.th[3], rain, FOUL, FOUL * (0.4 + 0.6 * min(rain * 2, 1)), 0];
      for (let i = 0; i < 4; i++) { UB[76 + i] = UBS[76 + i] = W[i]; UB[84 + i] = UBS[84 + i] = W[4 + i]; } }
    { const b = HO.basins[0]; UB[80] = UBS[80] = b ? b[0] : 0; UB[81] = UBS[81] = b ? b[1] : 0; UB[82] = UBS[82] = b ? b[2] : -1e4; UB[83] = UBS[83] = TH.ridge === undefined ? 1 : TH.ridge; }   // the lake, if the hole has one
    UBS[58] = 1;
    Q.writeBuffer(uboS, 0, UBS);
  }
  { // shadows are baked for where the sun stands: ground, every tree, and (on High) the clumps of sea oats
    const e = device.createCommandEncoder();
    const r = e.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: tShadow.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    r.setBindGroup(0, bg0s);
    r.setPipeline(pTerrSh); r.setVertexBuffer(0, vbTerrain); r.setIndexBuffer(ibTerrain, 'uint32'); r.drawIndexed(NTI);
    const lod = LV ? 1 : 0;
    r.setPipeline(pSolidSh); r.setVertexBuffer(0, vbMesh); r.setIndexBuffer(ibMesh, 'uint32'); r.setVertexBuffer(1, ibBig);
    for (let k = 0; k < NM; k++) { const o = (k * 3 + lod) * 3, c = MST[k + 1] - MST[k]; if (c && MS[o] && !isBeast(k)) r.drawIndexed(MS[o], c, MS[o + 1], MS[o + 2], MST[k]); }
    r.setPipeline(pCardSh); r.setVertexBuffer(0, vbCards); r.setIndexBuffer(ibCards, 'uint32'); r.setVertexBuffer(1, ibBig);
    for (let k = 0; k < NM; k++) { const o = (k * 3 + lod) * 3, c = MST[k + 1] - MST[k]; if (c && MC[o] && !isBeast(k)) r.drawIndexed(MC[o], c, MC[o + 1], MC[o + 2], MST[k]); }
    if (!LV) for (const g of Wd.groups) if (MODELS[g.m].name === 'oats') { const o = g.m * 9; r.setVertexBuffer(1, g.buf); r.drawIndexed(MC[o], g.n, MC[o + 1], MC[o + 2], 0); }
    r.end();
    Q.submit([e.finish()]);
  }
}
// builds hole n: the land, the plants, the light and its baked shadows
async function buildHole(n) {
  setHole(n);
  await say(`${TH.say ? TH.say[0] : 'Raising the dunes'} of the ${ORD[n]}…`, 0.45, 1200);
  T = genTerrain();
  await say(`${TH.say ? TH.say[1] : 'Planting sea oats and palmettos'}…`, 0.8, 1800);
  for (const g of Wd ? Wd.groups : []) g.buf.destroy();
  Wd = growCoast(T, MDL);
  await say('Letting the evening light in…', 0.95, 700);
  // geometry to the GPU
  Q.writeBuffer(vbTerrain, 0, T.vb); Q.writeBuffer(ibTerrain, 0, T.ib);
  TLO = T.lo; THI = T.hi; BD = Wd.bigData; NB = Wd.nb; MST = Wd.mStart;
  if (ibBig) { ibBig.destroy(); ibDyn.destroy(); }
  ibBig = buf(BD, BU.VERTEX);                                  // every big thing once, for the shadow bake
  DYN = new Float32Array(max(NB, 1) * 36); ibDyn = device.createBuffer({ size: DYN.byteLength, usage: BU.VERTEX | BU.COPY_DST });
  for (const g of Wd.groups) g.buf = buf(g.data, BU.VERTEX);
  Q.writeTexture({ texture: tMap }, Wd.gm, { bytesPerRow: 2048 }, [512, 512]);
  Q.writeTexture({ texture: tCourse }, T.cm, { bytesPerRow: 8192 }, [1024, 1024]);
  relight();
  for (const g of Wd.groups) g.data = 0; // the GPU has its own copies now
  Wd.gm = T.vb = T.ib = T.cm = 0;
  BIRDS.reset(); BEASTS.reset(); setPoses(); golfHole();
}

// ---------------------------------------------------------------- render targets (rebuilt on resize)
// The scene is drawn at `pix` pixels and scaled up to the window. frame() tunes it and the draw distance scale `det`
// for 60 fps; both start where the last visit left them.
const PIXMAX = 2560 * 1440, PIXMIN = mob ? 25e4 : 5e5, DETMIN = 0.45;
let W = 0, H = 0, DW = 0, DH = 0, pix = +QS.get('px') || +SV[1] || (LV > 1 ? 41e4 : mob ? 1280 * 720 : PIXMAX), det = +SV[2] || 1, dynK = 0, dynT = 0, dynG = 0, dynGN = 0, dynBad = 0, dynOk = 0, dynWait = 3;
let passScene, passRays, passBlur, bgBlur, passPost, bgRays, bgPost, bloomPass = [], bloomBG = [], targets = [];
// ?cap draws into a texture instead of the page, for automated screenshots where a canvas can't be shown
const CAP = QS.has('cap'); let capTex, capView;
const NBL = 6;
function resize() {
  DW = max(2, round(canvas.clientWidth * devicePixelRatio)); DH = max(2, round(canvas.clientHeight * devicePixelRatio));
  const s = min(1, sqrt(pix / (DW * DH)));
  const w = max(2, round(DW * s) & ~1), h = max(2, round(DH * s) & ~1);
  if (w === W && h === H) return;
  dynK = dynG = dynGN = 0; dynT = -300; // let the new size settle before measuring again
  W = w; H = h; canvas.width = W; canvas.height = H;
  ctx.configure({ device, format: FMT, alphaMode: 'opaque' });
  for (const t of targets) t.destroy();
  const tMS = tex(AA > 1 ? W : 1, H, HDR, TU.RENDER_ATTACHMENT, { samples: AA }), tDp = tex(W, H, DEPTH, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING, { samples: AA });
  const tRes = tex(W, H, HDR, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING), tRay = tex(W / 2, H / 2, HDR, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING), tRay2 = tex(W / 2, H / 2, HDR, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING);
  targets = [tMS, tDp, tRes, tRay, tRay2];
  if (CAP) { capTex = tex(W, H, FMT, TU.RENDER_ATTACHMENT | TU.COPY_SRC); capView = capTex.createView(); targets.push(capTex); }
  const bl = [];
  for (let i = 0; i < NBL; i++) { const t = tex(max(1, W >> (i + 1)), max(1, H >> (i + 1)), HDR, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING); bl.push(t); targets.push(t); }
  const vDp = tDp.createView(), vRes = tRes.createView(), vRay = tRay.createView(), vRay2 = tRay2.createView(), vBl = bl.map((t) => t.createView());
  // without anti-aliasing (Low) the scene goes straight into the resolve target, and tMS is one unused column
  passScene = { colorAttachments: [{ view: AA > 1 ? tMS.createView() : vRes, resolveTarget: AA > 1 ? vRes : undefined, loadOp: 'clear', storeOp: AA > 1 ? 'discard' : 'store', clearValue: [0, 0, 0, 1] }],
    depthStencilAttachment: { view: vDp, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } };
  passRays = { colorAttachments: [colorAtt(vRay, true)] };
  passBlur = { colorAttachments: [colorAtt(vRay2, true)] };
  bgBlur = device.createBindGroup({ layout: pRB.getBindGroupLayout(0), entries: [{ binding: 0, resource: vRay }] });
  passPost = { colorAttachments: [{ view: null, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] };
  bgRays = device.createBindGroup({ layout: pRays.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubo } }, { binding: 1, resource: sCmp },
    { binding: 2, resource: tShadow.createView() }, { binding: 3, resource: vDp }, { binding: 4, resource: sRep }, { binding: 5, resource: tDetail.createView() }] });
  bgPost = device.createBindGroup({ layout: pPost.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubo } }, { binding: 1, resource: sClamp }, { binding: 2, resource: vRes },
    { binding: 3, resource: vRay2 }, { binding: 4, resource: vBl[0] }, { binding: 5, resource: vDp }] });
  bloomPass = []; bloomBG = [];
  // down: res -> b0 -> ... -> b5 ; up: b5 -> b4 (additive) ... -> b0
  for (let i = 0; i < NBL; i++) { bloomPass.push({ colorAttachments: [colorAtt(vBl[i], true)] }); bloomBG.push(blitBG(i ? vBl[i - 1] : vRes)); }
  for (let i = NBL - 1; i > 0; i--) { bloomPass.push({ colorAttachments: [colorAtt(vBl[i - 1], false)] }); bloomBG.push(blitBG(vBl[i])); }
  UB[52] = W; UB[53] = H; UB[54] = 1 / W; UB[55] = 1 / H;
}
resize();
addEventListener('resize', resize);
addEventListener('resize', () => stickUI());

// ---------------------------------------------------------------- timing (GPU timestamp queries)
// per-frame float state lives in one preallocated array, so the frame loop allocates no heap numbers
const F = new Float64Array(40), P6 = new Float64Array(6);
const CX = 0, CY = 1, CZ = 2, YAW = 3, PIT = 4, FX = 5, FY = 6, FZ = 7, RX = 8, RZ = 9, UX = 10, UY = 11, UZ = 12, VX = 13, VY = 14, VZ = 15, TIME = 16, LAST = 18, GPU = 19, HUDT = 20,
  EYE = 21, BOB = 22, SPD = 23, EXA = 24, WADE = 25, GUST = 26;
let qs, qResolve, qRead = [], tsBegin, tsEnd;
if (hasTS) {
  qs = device.createQuerySet({ type: 'timestamp', count: 2 });
  qResolve = device.createBuffer({ size: 16, usage: BU.QUERY_RESOLVE | BU.COPY_SRC });
  for (let i = 0; i < 6; i++) {
    const b = device.createBuffer({ size: 16, usage: BU.MAP_READ | BU.COPY_DST });
    const o = { b, busy: false, done: null };
    o.done = () => {
      const a = new BigInt64Array(b.getMappedRange());
      const ms = Number(a[1] - a[0]) / 1e6; F[GPU] = ms; b.unmap(); o.busy = false;
      if (dynT > 0 && ms > 0 && ms < 1e3) { dynG += ms; dynGN++; }
    };
    qRead.push(o);
  }
  tsBegin = { querySet: qs, beginningOfPassWriteIndex: 0 }; tsEnd = { querySet: qs, endOfPassWriteIndex: 1 };
}

// ---------------------------------------------------------------- camera
// aim the camera from P6 = position + look-at point
function aim() {
  const dx = P6[3] - P6[0], dy = P6[4] - P6[1], dz = P6[5] - P6[2];
  F[CX] = P6[0]; F[CY] = F[EYE] = P6[1]; F[CZ] = P6[2];
  F[YAW] = atan2(dx, -dz); F[PIT] = atan2(dy, sqrt(dx * dx + dz * dz));
  F[VX] = F[VY] = F[VZ] = 0;
}
const lookAt = (x, y, z, tx, ty, tz) => { P6[0] = x; P6[1] = y; P6[2] = z; P6[3] = tx; P6[4] = ty; P6[5] = tz; aim(); };
const EYEH = 1.68;
let fly = false, onG = true;
// viewpoints (keys 1-6), found on each hole: [fly, x, y, z, look-at x, y, z]
const POSES = [], POSEN = ['The tee', 'The green', 'On the beach', 'The dunes', 'The marsh', 'Over the island'];
function setPoses() {
  POSES.length = 0;
  const stand = (x, z, tx, ty, tz, up = 0) => { POSES.push([0, x, gh(x, z) + EYEH + up, z, tx, ty, tz]); };
  const gy = gh(GRN[0], GRN[1]), mx = (TEE[0] + GRN[0]) / 2, a = AP[1];
  // 1: on the tee, looking down the hole
  stand(TEE[0] - TDX * 3.4, TEE[1] - TDZ * 3.4, a[0], gh(a[0], a[1]) + 2.5, a[1]);
  // 2: behind the green, looking over it to the sea and the sun (from the fairway side where that would be in the water)
  { let x = GRN[0] - SUN[0] * 21 - 3, z = GRN[1] - SUN[2] * 21 - 5; if (gh(x, z) < 0.6) { x = GRN[0] - HDX * 22; z = GRN[1] - HDZ * 22; }
    if (gh(x, z) < 0.6) { x = GRN[0]; z = GRN[1] - 8; }
    stand(x, z, x + (GRN[0] - x) * 2.5, gy - 1.1, z + (GRN[1] - z) * 2.5, max(0.5, gy + 0.4 - gh(x, z))); }   // (never from below the green)
  if (HO.land) {
    // inland. 3: by the water (beside the steepest fall of a stream, or on the shore of the lake, or failing both by the fairway)
    POSEN[2] = 'By the water'; POSEN[3] = 'The ridge'; POSEN[4] = 'Over the fairway'; POSEN[5] = 'Over the mountain';
    let wx = mx, wz = (TEE[1] + GRN[1]) / 2, tx = GRN[0], tz = GRN[1], best = -1;
    for (const f of T.falls) if (f[2] > best && abs(f[0]) < 200 && abs(f[1]) < 200) { best = f[2]; tx = f[0]; tz = f[1]; }
    if (best < 0 && HO.basins.length) { const b = HO.basins[0], l = hypot(GRN[0] - b[0], GRN[1] - b[1]); tx = b[0] + (GRN[0] - b[0]) / l * (b[2] - 6); tz = b[1] + (GRN[1] - b[1]) / l * (b[2] - 6); }
    { let bd = -1e9; for (let a = 0; a < TAU; a += 0.3) { const x = tx + cos(a) * 17, z = tz + sin(a) * 17, s = gh(x, z) < 0.4 || strm(x, z) > -1.5 ? -1e9 : -gh(x, z) + 6 * (cos(a) * SUN[0] + sin(a) * SUN[2]); if (s > bd) { bd = s; wx = x; wz = z; } } }
    stand(wx, wz, tx, gh(tx, tz) + 1.5, tz, 0.3);
    // 4: on the highest ground near the hole, looking down at the green
    { let bx = mx, bz = wz, bh = -1; for (let x = -190; x <= 190; x += 6) for (let z = -190; z <= 190; z += 6) { const h = gh(x, z) - 0.06 * hypot(x - GRN[0], z - GRN[1]); if (h > bh && flat(x, z) > 0.75) { bh = h; bx = x; bz = z; } }
      POSES.push([1, bx, gh(bx, bz) + 26, bz, GRN[0], gy, GRN[1]]); }
    // 5: low over the fairway, looking to the green
    { alongAt(APL[APL.length - 1] * 0.45); const x = P2[0], z = P2[1]; POSES.push([1, x - HDX * 30, gh(x, z) + 9, z - HDZ * 30, GRN[0], gy + 2, GRN[1]]); }
    // 6: high over it all, behind the tee
    POSES.push([1, clamp(TEE[0] - HDX * 100, -215, 215), max(TEE[2], gy) + 95 + HLEN * 0.08, clamp(TEE[1] - HDZ * 100, -215, 215), GRN[0] - HDX * 40, gy, GRN[1] - HDZ * 40]);
    return;
  }
  POSEN[2] = 'On the beach'; POSEN[3] = 'The dunes'; POSEN[4] = 'The marsh'; POSEN[5] = 'Over the island';
  // 3: at the edge of the surf
  { const x = clamp(mx, -150, 150), z = T.zs(x) - 5; POSES.push([0, x, max(gh(x, z), SEA) + EYEH, z, x + SUN[0] * 80 + 20, 2.2, z + SUN[2] * 80 - 12]); }
  // 4: on the crest of the dunes, among the sea oats
  { let bx = mx, bz = T.zs(mx) - 58, bh = 0; for (let x = mx - 40; x < mx + 40; x += 1.5) { const zc = T.zs(x); for (let z = zc - 80; z < zc - 40; z += 1.5) { const h = gh(x, z); if (h > bh) { bh = h; bx = x; bz = z; } } }
    POSES.push([1, bx - HDX * 5, bh + 1.5, bz - 3.5, bx + HDX * 60, bh - 6, bz + 30]); }
  // 5: over the marsh, low above a creek
  { const P = T.creeks.find((c) => c.length > 31), p = P ? P[16] : [mx, T.zn(mx) + 40], q = P ? P[30] : [mx, T.zn(mx)]; POSES.push([1, p[0] + 5, 3.4, p[1] + 6, q[0] + 20, 0.3, q[1] - 40]); }
  // 6: high over the island, behind the tee
  POSES.push([1, TEE[0] - HDX * 95, 78 + HLEN * 0.08, TEE[1] - HDZ * 95 - 70, GRN[0] - HDX * 30, 0, GRN[1] + 20]);
}
const goPose = (i) => { const p = POSES[i]; fly = !!p[0]; onG = !fly; lookAt(p[1], p[2], p[3], p[4], p[5], p[6]); };

// ---------------------------------------------------------------- frame
let hud = false;
let kf = 0, kb = 0, kl = 0, kr = 0, ku = 0, kd = 0, ks = 0, kj = 0, mdx = 0, mdy = 0, lkx = 0, lky = 0, l2x = 0, l2y = 0, hN = 0, hMax = 0, hMin = 1e9, hPer = 1e9, hLate = 0, hTot = 0,
  mvOn = false, mvId = 0, mx0 = 0, my0 = 0, mjx = 0, mjy = 0, lkOn = false, lkId = 0, ltx = 0, lty = 0; // touch: the walking stick and the looking finger
const TANH = 0.6, NEAR = 0.1;
let EXPO = 0.68, RAYS = 0.04;
const submitList = [null];
const rowOrd = new Uint8Array(CELLS);
// Draws the cells of a cell-sorted buffer that are in view and nearer than `far`, as merged runs, nearest rows first:
// instances of a mesh (n indices from i0, base vertex v0), or with n = 0 the ground itself.
function drawCells(r, start, far, mar, n, i0, v0) {
  const cx = F[CX], cy = F[CY], cz = F[CZ], fx = F[FX], fy = F[FY], fz = F[FZ], rx = F[RX], rz = F[RZ], ux = F[UX], uy = F[UY], uz = F[UZ];
  const tx = TANH * W / H, hw = CELLW * 0.5, ex = hw + mar, max2 = far * far;
  for (let k = 0; k < CELLS; k++) {
    const rw = rowOrd[k], row = rw * CELLS, pz = (rw + 0.5) * CELLW - HW - cz, hz = max(abs(pz) - hw, 0);
    if (hz * hz >= max2) continue;
    let run = -1;
    for (let x = 0; x <= CELLS; x++) {
      const c = row + x; let v = false;
      if (x < CELLS && start[c + 1] > start[c]) {
        const l = TLO[c], h = THI[c] + mar;
        const px = (x + 0.5) * CELLW - HW - cx, py = (l + h) * 0.5 - cy, ey = (h - l) * 0.5 + 0.5, hx = max(abs(px) - hw, 0);
        if (hx * hx + hz * hz < max2) {
          const lim = px * fx + py * fy + pz * fz + ex * abs(fx) + ey * abs(fy) + ex * abs(fz);
          if (lim >= 0 && abs(px * rx + pz * rz) - ex * (abs(rx) + abs(rz)) <= lim * tx) v = abs(px * ux + py * uy + pz * uz) - ex * (abs(ux) + abs(uz)) - ey * abs(uy) <= lim * TANH;
        }
      }
      if (v) { if (run < 0) run = c; } else if (run >= 0) {
        const a = start[run], cnt = start[c] - a;
        if (n) r.drawIndexed(n, cnt, i0, v0, a); else r.drawIndexed(cnt * 6, 1, a * 6, 0, 0);
        run = -1;
      }
    }
  }
}
// Sorts the trees and other big things in view into three levels of detail (instances for this frame, in DYN).
// Near a boundary a thing is drawn in both levels: first the coarser foliage fades in over the finer, then the finer
// fades out. The last float of an instance is that fade; its sign says whether this level also draws the trunk
// (trunks switch at once, half way).
function fillBig() {
  const cx = F[CX], cy = F[CY], cz = F[CZ], fx = F[FX], fy = F[FY], fz = F[FZ], rx = F[RX], rz = F[RZ], ux = F[UX], uy = F[UY], uz = F[UZ];
  const tx = TANH * W / H, kx = sqrt(1 + tx * tx), ky = sqrt(1 + TANH * TANH);
  for (let m = 0; m < NM; m++) {
    const i0 = MST[m], i1 = MST[m + 1], n = i1 - i0;
    let n0 = 0, n1 = 0, n2 = 0;
    if (n) {
      const ld = MODELS[m].ld, d0 = ld[0] * det, d1 = ld[1] * det, d2 = ld[2] * det, b0 = d0 * 0.82, m0 = d0 * 0.91, b1 = d1 * 0.86, m1 = d1 * 0.93, b2 = d2 * 0.9, hh = MB[m * 2], br = MB[m * 2 + 1], base = i0 * 36;
      for (let i = i0; i < i1; i++) {
        const o = i * 12, sc = BD[o + 3], dx = BD[o] - cx, dz = BD[o + 2] - cz, q2 = dx * dx + dz * dz;
        if (q2 > d2 * d2) continue;
        const dy = BD[o + 1] + hh * sc - cy, rs = br * sc, zf = dx * fx + dy * fy + dz * fz;
        if (zf < -rs || abs(dx * rx + dz * rz) > zf * tx + rs * kx || abs(dx * ux + dy * uy + dz * uz) > zf * TANH + rs * ky) continue;
        const d = sqrt(q2);
        if (d < d0) {
          const w = base + n0++ * 12;
          for (let j = 0; j < 11; j++) DYN[w + j] = BD[o + j];
          DYN[w + 11] = d < m0 ? 1 : m0 - d < 0 ? (d - d0) / (d0 - m0) : 1; // 1, then down to 0 (negative: no trunk)
        }
        if (d > b0 && d < d1) {
          const w = base + (n + n1++) * 12;
          for (let j = 0; j < 11; j++) DYN[w + j] = BD[o + j];
          DYN[w + 11] = d < m0 ? (b0 - d) / (m0 - b0) : d < m1 ? 1 : (d - d1) / (d1 - m1);
        }
        if (d > b1) {
          const w = base + (2 * n + n2++) * 12;
          for (let j = 0; j < 11; j++) DYN[w + j] = BD[o + j];
          DYN[w + 11] = d < m1 ? (b1 - d) / (m1 - b1) : d > b2 ? (d2 - d) / (d2 - b2) : 1;
        }
      }
    }
    dynN[m * 3] = n0; dynN[m * 3 + 1] = n1; dynN[m * 3 + 2] = n2;
  }
  Q.writeBuffer(ibDyn, 0, DYN);
}
// draws the big things: R = MS for trunks and stones, MC for foliage
function drawBig(r, R) {
  for (let m = 0; m < NM; m++) {
    const n = MST[m + 1] - MST[m];
    for (let k = 0; k < 3; k++) { const c = dynN[m * 3 + k], o = (m * 3 + k) * 3; if (c && R[o]) r.drawIndexed(R[o], c, R[o + 1], R[o + 2], MST[m] * 3 + k * n); }
  }
}
function render() {
  // camera basis (right vector is horizontal)
  const cx = F[CX], cy = F[CY], cz = F[CZ], pitch = F[PIT], yaw = F[YAW];
  const cp = cos(pitch), fy = sin(pitch), rx = cos(yaw), rz = sin(yaw), fx = cp * rz, fz = -cp * rx;
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  F[FX] = fx; F[FY] = fy; F[FZ] = fz; F[RX] = rx; F[RZ] = rz; F[UX] = ux; F[UY] = uy; F[UZ] = uz;
  const asp = W / H, sx = 1 / (TANH * asp), sy = 1 / TANH, m = UB;
  m[0] = rx * sx; m[4] = 0; m[8] = rz * sx; m[12] = -(rx * cx + rz * cz) * sx;
  m[1] = ux * sy; m[5] = uy * sy; m[9] = uz * sy; m[13] = -(ux * cx + uy * cy + uz * cz) * sy;
  m[2] = 0; m[6] = 0; m[10] = 0; m[14] = NEAR;
  m[3] = fx; m[7] = fy; m[11] = fz; m[15] = -(fx * cx + fy * cy + fz * cz);
  m[32] = cx; m[33] = cy; m[34] = cz; m[35] = F[TIME];
  m[36] = rx; m[37] = 0; m[38] = rz; m[39] = TANH * asp;
  m[40] = ux; m[41] = uy; m[42] = uz; m[43] = TANH;
  m[44] = fx; m[45] = fy; m[46] = fz; m[47] = NEAR;
  m[56] = EXPO * SUNX * F[EXA]; m[57] = RAYS; m[58] = det; m[66] = F[GUST];
  golfUniforms(m);
  Q.writeBuffer(ubo, 0, UB);

  { let cr = floor((cz + HW) / CELLW) | 0; cr = cr < 0 ? 0 : cr > CELLS - 1 ? CELLS - 1 : cr; let n = 0; rowOrd[n++] = cr; for (let d = 1; d < CELLS; d++) { if (cr - d >= 0) rowOrd[n++] = cr - d; if (cr + d < CELLS) rowOrd[n++] = cr + d; } }
  fillBig();
  const e = device.createCommandEncoder();
  let slot = null;
  if (hasTS) { for (let i = 0; i < qRead.length; i++) if (!qRead[i].busy) { slot = qRead[i]; break; } }
  passScene.timestampWrites = slot ? tsBegin : undefined;
  passPost.timestampWrites = slot ? tsEnd : undefined;
  // scene: ground, then trunks, the ball and the birds, foliage, sky, water, and what blends over them
  let r = e.beginRenderPass(passScene);
  r.setBindGroup(0, bg0);
  r.setPipeline(pTerrain); r.setVertexBuffer(0, vbTerrain); r.setIndexBuffer(ibTerrain, 'uint32');
  drawCells(r, TSTART, 1e4, 0.5, 0, 0, 0);
  r.setPipeline(pSolid); r.setVertexBuffer(0, vbMesh); r.setIndexBuffer(ibMesh, 'uint32'); r.setVertexBuffer(1, ibDyn);
  drawBig(r, MS);
  for (let i = 0; i < Wd.groups.length; i++) { const g = Wd.groups[i], o = g.m * 9; if (MS[o]) { r.setVertexBuffer(1, g.buf); drawCells(r, g.start, g.far * det, 2, MS[o], MS[o + 1], MS[o + 2]); } }
  BIRDS.draw(r); golfDraw(r, 0);
  r.setBindGroup(0, bg0);
  r.setPipeline(pCard); r.setVertexBuffer(0, vbCards); r.setIndexBuffer(ibCards, 'uint32'); r.setVertexBuffer(1, ibDyn);
  drawBig(r, MC);
  for (let i = 0; i < Wd.groups.length; i++) { const g = Wd.groups[i], o = g.m * 9; if (MC[o]) { r.setVertexBuffer(1, g.buf); drawCells(r, g.start, g.far * det, 2, MC[o], MC[o + 1], MC[o + 2]); } }
  r.setPipeline(pSky); r.draw(4);
  r.setPipeline(pWater); r.draw(4);
  golfDraw(r, 1);
  r.setPipeline(pMote); r.setVertexBuffer(0, ibMotes); r.draw(4, nMote);
  if (UB[84] > 0) { r.setPipeline(pRain); r.draw(4, nMote); }   // rain, when it is raining
  r.end();
  // light shafts
  r = e.beginRenderPass(passRays); r.setPipeline(pRays); r.setBindGroup(0, bgRays); r.draw(3); r.end();
  r = e.beginRenderPass(passBlur); r.setPipeline(pRB); r.setBindGroup(0, bgBlur); r.draw(3); r.end();
  // bloom
  for (let i = 0; i < bloomPass.length; i++) {
    r = e.beginRenderPass(bloomPass[i]); r.setPipeline(i === 0 ? pDown0 : i < NBL ? pDown : pUp); r.setBindGroup(0, bloomBG[i]); r.draw(3); r.end();
  }
  // composite
  passPost.colorAttachments[0].view = CAP ? capView : ctx.getCurrentTexture().createView();
  r = e.beginRenderPass(passPost); r.setPipeline(pPost); r.setBindGroup(0, bgPost); r.draw(3); r.end();
  if (slot) { e.resolveQuerySet(qs, 0, 2, qResolve, 0); e.copyBufferToBuffer(qResolve, 0, slot.b, 0, 16); }
  submitList[0] = e.finish();
  Q.submit(submitList);
  if (slot) { slot.busy = true; slot.b.mapAsync(GPUMapMode.READ).then(slot.done); }
}

// pushes the point (A[ix], A[iz]) of radius `rad` out of the trunks, rocks and logs around it; true if it touched one
function pushOut(A, ix, iz, rad) {
  let x = A[ix], z = A[iz], hit = false;
  const gx = ((x + HW) / 4) | 0, gz = ((z + HW) / 4) | 0, cs = Wd.cs, cl = Wd.cl;
  for (let j = gz - 1; j <= gz + 1; j++) for (let i = gx - 1; i <= gx + 1; i++) {
    if (i < 0 || j < 0 || i > 119 || j > 119) continue;
    for (let k = cs[i + 120 * j], e = cs[i + 120 * j + 1]; k < e; k++) {
      const dx = x - cl[k * 3], dz = z - cl[k * 3 + 1], q = cl[k * 3 + 2] + rad, d2 = dx * dx + dz * dz;
      if (d2 < q * q && d2 > 1e-9) { const d = sqrt(d2), p = (q - d) / d; x += dx * p; z += dz * p; hit = true; }
    }
  }
  A[ix] = x; A[iz] = z;
  return hit;
}

let loading = true; // a hole is being built: nothing is drawn meanwhile
function frame(now) {
  requestAnimationFrame(frame);
  if (loading) { F[LAST] = now; return; }
  const dtr = now - F[LAST]; F[LAST] = now;
  let dt = dtr / 1000; if (dt > 0.1) dt = 0.1;
  // Dynamic resolution for 60 fps: every second (0.4 s behind the menu) scale the load by k
  if (dtr < 1e3 && (dynT += dtr) > 0 && (dynK++, dynT > (menu ? 400 : 1000))) {
    const a = dynT / dynK, g = dynGN ? dynG / dynGN : 0; let k = 1;
    // with GPU timing: keep it between 9.8 and 13.6 ms
    if (g) { if (g > 13.6 || g < 9.8) k = 11.7 / g; }
    // without: slow for two periods in a row means fewer pixels, and twice as long before trying to go back up
    else if (a > 17.6) { dynOk = 0; if (++dynBad > 1) { k = 15 / a; dynBad = 0; dynWait = min(dynWait * 2, 60); } }
    // at the display's rate there is no telling if there is room, so try a little more now and then
    else { dynBad = 0; if (a < 12.5) k = 15 / a; else if (++dynOk > dynWait) { k = 1.17; dynOk = 0; } }
    k = k < 0.5 ? 0.5 : k > 1.7 ? 1.7 : k; const top = min(PIXMAX, DW * DH), mid = max(top / 2, PIXMIN), was = pix + det;
    // too slow: pixels down to `mid` first, then draw distance, then the remaining pixels; faster goes back the same way
    if (k < 1 ? pix > mid || det <= DETMIN : pix < mid || det >= 1) {
      const end = k < 1 ? (det > DETMIN ? mid : PIXMIN) : det < 1 ? mid : top;
      pix *= k; if (k < 1 ? pix < end : pix > end) pix = end;
    } else { det *= sqrt(k); det = det < DETMIN ? DETMIN : det > 1 ? 1 : det; }
    if (was !== pix + det) keep('majesticgolf', [LV, pix < top ? pix | 0 : '', det]); // nothing kept at full resolution
    dynK = dynT = dynG = dynGN = 0; resize();
  }
  // drawing off screen nothing paces the frames: wait for the GPU to finish the last one
  if (CAP) { if (busy) return; busy = true; Q.onSubmittedWorkDone().then(idle); }
  tick(dt);
  render();
  if (hud) {
    hN++; if (dtr > hMax) hMax = dtr; if (dtr < hMin) hMin = dtr; if (dtr > hPer * 1.5) { hLate++; hTot++; }
    F[HUDT] += dtr / 1000;
    if (F[HUDT] > 0.5) { info.textContent = `${(hN / F[HUDT]).toFixed(0)} fps  ·  worst frame ${hMax.toFixed(1)} ms  ·  late frames ${hLate} (total ${hTot})  ·  GPU ${F[GPU].toFixed(2)} ms  ·  ${W}x${H} (${W * 100 / DW | 0}%)  ·  seed ${SEEDS}`; F[HUDT] = 0; hPer = hMin; hN = 0; hMax = 0; hMin = 1e9; hLate = 0; }
  }
}
let busy = false;
const idle = () => { busy = false; };
// moves the camera and the world on by dt seconds
function tick(dt) {
  F[TIME] += dt;
  // the wind comes in slow gusts
  F[GUST] = 0.6 + 0.3 * sin(F[TIME] * 0.11) + 0.2 * sin(F[TIME] * 0.29 + 1.3);
  // mouse look through two cascaded low-pass stages
  const kq = 1 - exp(-dt * 30); lkx += mdx * 0.0022; lky += mdy * 0.0022; mdx = 0; mdy = 0;
  const ax = lkx * kq, ay = lky * kq; lkx -= ax; lky -= ay; l2x += ax; l2y += ay;
  const dyw = l2x * kq, dpt = l2y * kq; l2x -= dyw; l2y -= dpt;
  // the game moves the camera while a shot is being lined up or watched; otherwise the visitor walks or flies
  if (!golfCam(dt, dyw, dpt)) {
    const yaw = F[YAW] + dyw; let pitch = F[PIT] - dpt; pitch = pitch < -1.55 ? -1.55 : pitch > 1.55 ? 1.55 : pitch;
    F[YAW] = yaw; F[PIT] = pitch;
    // keys, or on a touch screen the stick under the left thumb (pushed to its edge: run)
    const mf = mvOn ? -mjy : kf - kb, mr = mvOn ? mjx : kr - kl, sy = sin(yaw), cw = cos(yaw), run = ks || (mvOn && mjx * mjx + mjy * mjy > 0.8);
    let x = F[CX], z = F[CZ], y = F[EYE];
    if (fly) {
      // free flight: the way the camera looks, plus Q / E straight down and up
      const sp = run ? 30 : 9, k = 1 - exp(-dt * 4.5), cp = cos(pitch);
      F[VX] += ((sy * cp * mf + cw * mr) * sp - F[VX]) * k; F[VY] += ((sin(pitch) * mf + ku - kd) * sp - F[VY]) * k; F[VZ] += ((-cw * cp * mf + sy * mr) * sp - F[VZ]) * k;
      x += F[VX] * dt; y += F[VY] * dt; z += F[VZ] * dt;
      const rad = sqrt(x * x + z * z); if (rad > 420) { x *= 420 / rad; z *= 420 / rad; }
      const g = max(gh(x, z), SEA + 0.4) + 0.6; y = y < g ? g : y > (HO.land ? 280 : 160) ? (HO.land ? 280 : 160) : y;
      F[BOB] = 0;
    } else {
      // on foot: slower in water and no deeper than the waist, a jump with Space
      const wd = wdepth(x, z), l = sqrt(mf * mf + mr * mr), sp = (run ? 6.4 : 2.8) * (wd > 0.12 ? 0.6 : 1) / (l > 1 ? l : 1), k = 1 - exp(-dt * (onG ? 9 : 1.5));
      F[WADE] = wd;
      F[VX] += ((sy * mf + cw * mr) * sp - F[VX]) * k; F[VZ] += ((-cw * mf + sy * mr) * sp - F[VZ]) * k;
      const x0 = x, z0 = z;
      x += F[VX] * dt; z += F[VZ] * dt;
      F[CX] = x; F[CZ] = z; pushOut(F, CX, CZ, 0.32); x = F[CX]; z = F[CZ];
      x = x < -236 ? -236 : x > 236 ? 236 : x; z = z < -236 ? -236 : z > 236 ? 236 : z;
      if (wdepth(x, z) > 1.05 && wdepth(x, z) > wd) { x = x0; z = z0; F[VX] = F[VZ] = 0; }
      const g = gh(x, z) + EYEH;
      if (onG) {
        if (kj) { F[VY] = 4.4; onG = false; kj = 0; } else { y += (g - y) * (1 - exp(-dt * 16)); F[VY] = 0; }
      } else {
        F[VY] -= 13 * dt; y += F[VY] * dt;
        if (y <= g) { y = g; onG = true; thud(-F[VY]); F[VY] = 0; }
      }
      // footsteps: a small dip of the head at each one
      const v = sqrt(F[VX] * F[VX] + F[VZ] * F[VZ]);
      if (onG && v > 0.3) { const b = F[BOB] + v * dt * 0.62; if (floor(b) > floor(F[BOB])) step(v, wd); F[BOB] = b; }
    }
    F[SPD] = sqrt(F[VX] * F[VX] + F[VZ] * F[VZ]);
    F[CX] = x; F[CZ] = z; F[EYE] = y;
    const amp = fly || !onG ? 0 : F[SPD] > 4 ? 0.05 : F[SPD] / 4 * 0.035;
    F[CY] = y - abs(sin(F[BOB] * PI)) * amp;
  }
  // the eye gets used to the shade under the trees
  const up = (F[CY] - gh(F[CX], F[CZ]) - 5) / 15, ex = 1 + 0.6 * coverAt(F[CX], F[CZ]) * (1 - (up < 0 ? 0 : up > 1 ? 1 : up));
  F[EXA] += (ex - F[EXA]) * (1 - exp(-dt * 0.9));
  golfTick(dt);
  BIRDS.update(dt); BEASTS.update(dt);
}

// ---------------------------------------------------------------- input
function toggleFly() {
  if (golfBusy()) return;
  if (gMode) { golfRoam(); fly = true; onG = false; note('Flying · G returns to your ball'); return; }
  // landing needs ground to land on
  if (fly && wdepth(F[CX], F[CZ]) > 0.9) note('Over the water: fly back to land to walk');
  else { fly = !fly; onG = false; F[VY] = 0; note(fly ? 'Flying · G returns to your ball' : 'On foot'); }
}
function nextPose() { if (golfBusy()) return; golfRoam(); view = (view + 1) % POSES.length; goPose(view); note(POSEN[view]); }
// step away from the ball on foot
function walkOff() { if (gMode === 1 || gMode === 3) { golfRoam(); fly = false; onG = false; note('On foot · G returns to your ball'); } }
let view = 0, noteT = 0;
// a line of text for a few seconds (the stats line shares the place)
const note = (m) => { if (hud) return; info.textContent = m; clearTimeout(noteT); noteT = setTimeout(() => { if (!hud) info.textContent = ''; }, 3200); };
const key = (e, v) => {
  switch (e.code) {
    case 'KeyW': case 'ArrowUp': kf = v; if (v) walkOff(); break; case 'KeyS': case 'ArrowDown': kb = v; if (v) walkOff(); break;
    case 'KeyA': case 'ArrowLeft': kl = v; if (v) walkOff(); break; case 'KeyD': case 'ArrowRight': kr = v; if (v) walkOff(); break;
    // Q and E: down and up while flying, a longer or shorter club at the ball
    case 'KeyE': ku = v; if (v && !e.repeat && gMode === 1) setClub(club + 1); break; case 'KeyQ': kd = v; if (v && !e.repeat && gMode === 1) setClub(club - 1); break;
    case 'ShiftLeft': case 'ShiftRight': ks = v; break;
    // Space: a tap of the swing at the ball (three make a shot), a jump on foot
    case 'Space': if (gMode === 1) { if (v && !e.repeat) swingTap(); } else if (v && !e.repeat && onG && !fly && !gMode) kj = 1; e.preventDefault(); break;
    default: if (v && !e.repeat) {
      if (e.code === 'KeyH') { hud = !hud; hTot = 0; hPer = 1e9; info.textContent = ''; }
      else if (e.code === 'KeyM') mute();
      else if (e.code === 'Escape') ui(true);
      else if (e.code === 'KeyF') toggleFly();
      else if (e.code === 'KeyG' || e.code === 'Enter') { if (gMode === 0) toBall(1.2); else if (gMode === 3 && e.code === 'Enter') nextHole(); }
      else if (e.code === 'KeyR') { if (!golfBusy()) golfReset(); }
      else if (e.code === 'KeyB') bookOpenAt();
      else if (e.code === 'KeyT') shotToggle();
      else if (e.code >= 'Digit1' && e.code <= 'Digit6' && !golfBusy()) { golfRoam(); view = e.code.charCodeAt(5) - 49; goPose(view); note(POSEN[view]); }
    }
  }
};
// with the yardage book open, keys turn its pages or close it; behind the menu only the stats and mute keys work
addEventListener('keydown', (e) => {
  if (bookOpen) { if (e.code === 'KeyB' || e.code === 'Escape') bookClose(); else if (e.code >= 'Digit1' && e.code <= 'Digit9') bookShow(e.code.charCodeAt(5) - 49); else if (e.code === 'Digit0' || e.code === 'KeyC') bookShow(-1); e.preventDefault(); return; }
  if (menu && e.code !== 'KeyH' && e.code !== 'KeyM' && e.code !== 'KeyB') return; sound(); key(e, 1);
});
addEventListener('keyup', (e) => key(e, 0));
const release = () => { kf = kb = kl = kr = ku = kd = ks = kj = 0; mvOn = lkOn = false; mjx = mjy = 0; swingCancel(); stickUI(); };
const capture = () => { sound(); const p = canvas.requestPointerLock?.({ unadjustedMovement: true }); if (p && p.catch) p.catch(() => canvas.requestPointerLock()).catch(() => 0); };
// Mouse: with the pointer captured, moving it looks around and a click is a tap of the swing. Where it can't be captured (some
// embedded viewers), dragging looks around instead.
let drag = false;
canvas.addEventListener('mousedown', (e) => { if (e.button) return; if (document.pointerLockElement === canvas) swingTap(); else { drag = true; capture(); } });
addEventListener('mouseup', () => { drag = false; });
addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas) { mdx += e.movementX; mdy += e.movementY; } else if (drag && !menu) { mdx -= e.movementX * 1.6; mdy -= e.movementY * 1.6; } });
addEventListener('blur', release);
// Touch: a finger that lands on the left half becomes the walking stick (it stays where it landed; the thumb's
// distance from there is the speed), any other finger turns the view. Fingers are told apart by identity only:
// their ids can be any number, negative ones included. At the ball there is no stick: both halves turn the aim.
const stick = $('j'), knob = stick.firstChild;
// the scene's size and a finger's place in it: the page lies on its side on a phone held upright
const scW = () => (rot.matches ? innerHeight : innerWidth), scH = () => (rot.matches ? innerWidth : innerHeight);
const scX = (t) => (rot.matches ? t.clientY : t.clientX), scY = (t) => (rot.matches ? innerWidth - t.clientX : t.clientY);
const stickR = () => max(44, min(scW(), scH()) * 0.15);
// shows the stick where the thumb is, or faintly at its resting place
function stickUI() {
  const R = stickR(), x = mvOn ? mx0 : scW() * 0.16, y = mvOn ? my0 : scH() * 0.62;
  stick.style.cssText = `left:${x}px;top:${y}px;width:${R * 2}px;height:${R * 2}px;opacity:${mvOn ? 0.7 : 0.3}`;
  knob.style.transform = `translate(${mjx * R}px,${mjy * R}px)`;
}
const touch = (e) => {
  e.preventDefault(); sound();
  const ts = e.touches, s = 1100 / min(innerWidth, innerHeight);
  let mv = null, lk = null;
  for (let i = 0; i < ts.length; i++) { const t = ts[i]; if (mvOn && t.identifier === mvId) mv = t; else if (lkOn && t.identifier === lkId) lk = t; }
  mvOn = !!mv; lkOn = !!lk;
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i]; if (t === mv || t === lk) continue;
    if (!mvOn && !gMode && scX(t) < scW() * 0.5) { mvOn = true; mvId = t.identifier; mv = t; mx0 = scX(t); my0 = scY(t); }
    else if (!lkOn) { lkOn = true; lkId = t.identifier; lk = t; ltx = scX(t); lty = scY(t); }
  }
  if (mv) { const R = stickR(); let jx = (scX(mv) - mx0) / R, jy = (scY(mv) - my0) / R; const l = hypot(jx, jy); if (l > 1) { jx /= l; jy /= l; } mjx = jx; mjy = jy; } else mjx = mjy = 0;
  if (lk) { const x = scX(lk), y = scY(lk); mdx += (x - ltx) * s; mdy += (y - lty) * s; ltx = x; lty = y; }
  stickUI();
};
for (const n of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) canvas.addEventListener(n, touch, { passive: false });
// on-screen buttons (shown on touch screens): Swing is tapped three times; Club steps through the bag; Walk / Ball
// swap between wandering and standing at the ball
{
  // (the tap counts from the moment the finger lands, not from when it lifts)
  $('ts').addEventListener('pointerdown', (e) => { e.preventDefault(); sound(); swingTap(); });
  // (past the last club it comes round to the longest that may be played from here)
  $('tc').onclick = () => { if (gMode === 1) setClub(club + 1 < CLUBS.length ? club + 1 : topClub()); };
  $('tw').onclick = () => { if (gMode === 1) walkOff(); else if (gMode === 0) toBall(1.2); };
  $('tfl').onclick = () => toggleFly();
}

// ---------------------------------------------------------------- menu
// The scene keeps rendering (blurred by CSS) behind the menu. Esc, losing the mouse or the corner button open it.
let menu = true;
const bGo = $('d');
const ui = (m) => {
  if (dead) return;
  menu = m; body.classList.toggle('m', m); body.classList.toggle('g', !m); body.classList.toggle('p', !m && !!document.pointerLockElement); body.classList.remove('l');
  // focus the start button so Enter works (delayed: it can't take focus while still hidden)
  if (m) { release(); setTimeout(() => menu && bGo.focus(), 100); } else document.activeElement.blur();
};
const go = (play) => {
  sound(); ui(false); bGo.textContent = 'Resume';
  if (play && gMode === 0) toBall(1.5);
  // phones: go fullscreen and ask for landscape; where that is refused the CSS rotation still applies
  if (mob) document.documentElement.requestFullscreen?.()?.then(() => screen.orientation.lock('landscape')).catch(() => 0);
  if (!mob) capture();
};
bGo.onclick = () => go(1); $('o').onclick = () => ui(true);
$('bw').onclick = () => { go(0); if (gMode) walkOff(); else note('Wander where you like · G takes you to the ball'); };
$('bv').onclick = () => { go(0); nextPose(); };
$('br').onclick = () => { go(0); golfReset(); };
$('bb').onclick = () => bookOpenAt(); $('tm').onclick = () => bookOpenAt();
$('sx').onclick = () => shotToggle();
// the card: on to the next hole, or put the card away and stay (G, or To ball, brings it back)
$('sa').onclick = () => { sound(); if (!mob) capture(); nextHole(); };
$('sw').onclick = () => { walkOff(); if (!mob) capture(); };
// any hole can be played from the menu
// any course too: it opens at the hole its round had reached
COURSES.forEach((c, i) => { const b = document.createElement('button'); b.innerHTML = '<b></b><small></small>'; b.firstChild.textContent = c.name; b.onclick = () => { if (i === CN) return; sound(); bGo.textContent = 'Resume'; if (!mob) capture(); loadHole(-1, 1, i); }; $('cp').append(b); });
$('hp').querySelectorAll('button').forEach((b, i) => { b.onclick = () => { sound(); bGo.textContent = 'Resume'; if (!mob) capture(); loadHole(i, 1); }; });
$('bn').onclick = () => { sound(); bGo.textContent = 'Resume'; if (!mob) capture(); newRound(); };
// the tabs under the start button: each opens its panel, or shuts it if it is the one open
{ const g = $('g'), tb = [...$('mt').querySelectorAll('button')]; tb.forEach((b, i) => { b.onclick = () => { sound(); g.dataset.t = g.dataset.t === '' + i ? '' : i; tb.forEach((x, j) => { x.className = g.dataset.t === '' + j ? 'on' : ''; }); }; }); }
// The sky: the time of day on a slider, the weather on a switch. With Auto lit the day passes with the round, and the
// slider shows where it has got to; moving the slider fixes the time for every hole. Either change relights the hole
// at once (the shadows are baked again), and both are kept between visits
const skyEl = { s: $('tod'), l: $('tl'), a: $('ta'), w: [...$('wq').querySelectorAll('button')] };
let skyDue = false;
function skyShow() {
  skyEl.s.value = round(dayOf(HN) * 100); skyEl.l.textContent = TOD < 0 ? dayName(dayOf(HN)) + ' · with the round' : dayName(TOD);
  skyEl.a.className = TOD < 0 ? 'on' : ''; skyEl.w.forEach((b, i) => { b.className = i === FOUL ? 'on' : ''; });
}
const skySet = () => { keep('majesticgolfSky', TOD + ',' + FOUL); skyShow(); if (loading || skyDue) return; skyDue = true; requestAnimationFrame(() => { skyDue = false; if (!loading) { relight(); golfSky(); } }); };
skyEl.s.oninput = () => { TOD = skyEl.s.value / 100; skySet(); };
skyEl.a.onclick = () => { sound(); TOD = -1; skySet(); };
skyEl.w.forEach((b, i) => { b.onclick = () => { sound(); FOUL = i; skySet(); }; });
// detail buttons: the current level is lit, the others reload with theirs
$('q').querySelectorAll('button').forEach((b, i) => { if (i === 2 - LV) b.className = 'on'; else b.onclick = () => reload(2 - i); });
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) body.classList.add('p'); else { body.classList.remove('p'); if (!mob && !EMBED && gMode !== 3 && !bookOpen) ui(true); } });
