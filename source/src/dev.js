// ============================================================================
// development tools: only in dev.html (npm run build:dev), never in index.html
// ============================================================================
// window.DF gives scripts (screenshots, tests) a handle on the running scene
window.DF = {
  F, get T() { return T; }, get Wd() { return Wd; }, BIRDS, MODELS, POSES, SUN, B, CLUBS, UB, get HOLES() { return HOLES; }, get ROUND() { return ROUND; }, get CN() { return CN; }, get PIN() { return PIN; }, get PINR() { return PINR; }, set pinr(v) { PINR = v; }, golfSky, get BEST() { return BEST; }, COURSES,
  course: (c, n = 0, play = 0) => loadHole(n, play, c),
  get trail() { return Array.from(TRL.subarray(0, trN * 3)); },
  book: (n) => bookOpenAt(n), bookShow: (n) => bookShow(n), bookClose: () => bookClose(), BOOK,
  // build hole n (0-based); with play, step onto its tee
  hole: (n, play) => loadHole(n, play), get loading() { return loading; }, get HN() { return HN; },
  // a robot plays the hole out: always the suggested club, aim and swing. Returns what happened on each stroke
  auto: (max = 14) => { const log = []; golfReset(); glT = 1;
    for (let k = 0; k < max && !holed; k++) { glT = 1; const c = CLUBS[club][0], d = pinD, l = LIES[lieNow]; strike(pRef, 0); for (let i = 0; i < 4000 && gMode === 2; i++) tick(1 / 60); glT = 1; log.push(`${c} from ${l} ${(d * 1.0936).toFixed(0)}yd`); }
    return { strokes, holed, par: PAR, log }; },
  look: (x, y, z, tx, ty, tz, f = true) => { golfRoam(); fly = f; onG = !f; lookAt(x, y, z, tx, ty, tz); F[EXA] = 1; },
  pose: (i) => { golfRoam(); goPose(i); tick(0); F[EXA] = 1; },
  hold: () => { dynT = -Infinity; },          // keep the resolution fixed
  hideMenu: () => { ui(false); },
  gh, wdepth, coverAt, surfAt, simShot, get T() { return T; }, BEASTS,
  // where the things of one kind stand on this hole (by the name its model was baked under)
  find: (name) => { const out = []; for (let m = 0; m < MODELS.length; m++) if (MODELS[m].name === name) for (let i = MST[m]; i < MST[m + 1]; i++) out.push([BD[i * 12], BD[i * 12 + 1], BD[i * 12 + 2]]); return out; },
  get size() { return [W, H]; },
  set: (o) => { if (o.expo !== undefined) EXPO = o.expo; if (o.rays !== undefined) RAYS = o.rays; if (o.dens !== undefined) UB[61] = o.dens; if (o.t !== undefined) F[TIME] = o.t; },
  sound, step, thud, mute,
  // golf: start the hole, put the ball somewhere, swing with a given power, and read the state of play
  golf: { reset: () => golfReset(), toBall: (d) => toBall(d), place: (x, z) => { placeBall(x, z); toBall(0.01); }, setClub: (c) => setClub(c), aim: (a) => { aimYaw = a; },
    swing: (p, e = 0) => { glT = 1; strike(p, e); }, tap: () => swingTap(),
    get state() { return { mode: gMode, strokes, club: CLUBS[club][0], lie: LIES[lieNow], pinD, pRef, aim: aimYaw, holed, ball: [B[0], B[1], B[2]], moving: B[6], swPh, swU, swP, glT }; } },
  // draw calls and triangles of one frame
  count: () => {
    const P = GPURenderPassEncoder.prototype, di = P.drawIndexed, d = P.draw; let calls = 0, tris = 0;
    P.drawIndexed = function (n, i = 1, ...a) { calls++; tris += n / 3 * i; return di.call(this, n, i, ...a); };
    P.draw = function (n, i = 1, ...a) { calls++; tris += (n - 2) * i; return d.call(this, n, i, ...a); };
    render(); P.drawIndexed = di; P.draw = d;
    // per model: instances per level of detail, and triangles of each level (trunk / foliage)
    const by = {}; let bigT = 0;
    MODELS.forEach((md, m) => { const b = by[md.name] ||= { n: [0, 0, 0], solid: [0, 0, 0], cards: [0, 0, 0], tris: 0 };
      for (let k = 0; k < 3; k++) { b.n[k] += dynN[m * 3 + k]; b.solid[k] = MS[(m * 3 + k) * 3] / 3; b.cards[k] = MC[(m * 3 + k) * 3] / 3; const t = dynN[m * 3 + k] * (MS[(m * 3 + k) * 3] + MC[(m * 3 + k) * 3]) / 3; b.tris += t; bigT += t; } });
    return { calls, tris: Math.round(tris), bigTris: Math.round(bigT), groups: Wd.groups.map((g) => MODELS[g.m].name + ':' + g.n).join(' '), by: Object.entries(by).filter((e) => e[1].tris).map((e) => e[0] + ' n=' + e[1].n + ' solid=' + e[1].solid + ' cards=' + e[1].cards + ' tris=' + Math.round(e[1].tris)).join(' | ') };
  },
  // hold keys down (f, b, l, r, run, jump) for the walk tests
  keys: (o) => { kf = o.f | 0; kb = o.b | 0; kl = o.l | 0; kr = o.r | 0; ks = o.run | 0; if (o.jump) kj = 1; },
  get state() { return { fly, onG, x: F[CX], y: F[EYE], z: F[CZ], spd: F[SPD], wade: F[WADE], yaw: F[YAW], pit: F[PIT] }; },
  get audio() { return AC ? AC.state + ' t=' + AC.currentTime.toFixed(2) : 'none'; },
  // where the instances of a model stand: [x, y, z, scale] each
  find: (name) => { const r = []; MODELS.forEach((md, m) => { if (md.name === name) for (let i = MST[m]; i < MST[m + 1]; i++) r.push([BD[i * 12], BD[i * 12 + 1], BD[i * 12 + 2], BD[i * 12 + 3], m]); }); return r; },
  // advance the world n steps of dt seconds without drawing
  tick: (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) tick(dt); },
  // draws a frame and returns it as a PNG data URL (needs ?cap)
  grab: async () => {
    await Q.onSubmittedWorkDone(); render();
    const bpr = (W * 4 + 255) & ~255, b = device.createBuffer({ size: bpr * H, usage: BU.MAP_READ | BU.COPY_DST }), e = device.createCommandEncoder();
    e.copyTextureToBuffer({ texture: capTex }, { buffer: b, bytesPerRow: bpr }, [W, H]); Q.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(b.getMappedRange()), img = new ImageData(W, H), bgr = FMT === 'bgra8unorm';
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * bpr + x * 4, o = (y * W + x) * 4; img.data[o] = src[i + (bgr ? 2 : 0)]; img.data[o + 1] = src[i + 1]; img.data[o + 2] = src[i + (bgr ? 0 : 2)]; img.data[o + 3] = 255; }
    b.unmap(); b.destroy();
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.getContext('2d').putImageData(img, 0, 0);
    return cv.toDataURL('image/png');
  },
};
