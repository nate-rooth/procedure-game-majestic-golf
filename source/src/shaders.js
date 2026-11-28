// ============================================================================
// WGSL sources
// ============================================================================

const S_SS = /*wgsl*/`
fn ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
`;
const S_NZ = /*wgsl*/`
fn h31(p: vec3f) -> f32 { var q = fract(p * vec3f(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn h33(p: vec3f) -> vec3f { var q = fract(p * vec3f(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yxx) * q.zyx); }
fn vn(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3f(1., 0., 0.)), u.x), mix(h31(i + vec3f(0., 1., 0.)), h31(i + vec3f(1., 1., 0.)), u.x), u.y),
             mix(mix(h31(i + vec3f(0., 0., 1.)), h31(i + vec3f(1., 0., 1.)), u.x), mix(h31(i + vec3f(0., 1., 1.)), h31(i + vec3f(1., 1., 1.)), u.x), u.y), u.z);
}
fn fbm(p: vec3f, n: i32) -> f32 {
  var a = .5; var s = 0.; var q = p;
  for (var i = 0; i < n; i++) { s += a * vn(q); q = q * 2.03 + vec3f(17.1, 31.7, 5.3); a *= .5; }
  return s / (1. - 2. * a);
}
`;

// ---------------------------------------------------------------- fullscreen helpers
const W_FS = /*wgsl*/`
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0., 1.); }
`;

// detail texture (tileable): rg = slope, b = height, a = mottling. Bark, sand, turf and ripples all read it.
const W_DETAIL = S_SS + S_NZ + W_FS + /*wgsl*/`
fn hp(p: vec2f, per: f32) -> f32 { return h31(vec3f(p - per * floor(p / per), per)); }
fn tn(p: vec2f, per: f32) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3. - 2. * f);
  return mix(mix(hp(i, per), hp(i + vec2f(1., 0.), per), u.x), mix(hp(i + vec2f(0., 1.), per), hp(i + vec2f(1., 1.), per), u.x), u.y);
}
fn tf(uv: vec2f, per: f32, n: i32) -> f32 { var a = .5; var s = 0.; var pr = per; for (var i = 0; i < n; i++) { s += a * tn(uv * pr + f32(i) * 7.3, pr); pr *= 2.; a *= .5; } return s / (1. - 2. * a); }
fn tw(p: vec2f, per: f32) -> vec3f {
  let i = floor(p); let f = fract(p); var d = vec2f(9.); var id = 0.;
  for (var x = -1; x <= 1; x++) { for (var y = -1; y <= 1; y++) {
    let o = vec2f(f32(x), f32(y)); let c = i + o; let cw = c - per * floor(c / per);
    let hh = h33(vec3f(cw, per)); let r = o + hh.xy - f; let l = dot(r, r);
    if (l < d.x) { d.y = d.x; d.x = l; id = hh.z; } else if (l < d.y) { d.y = l; }
  } }
  return vec3f(sqrt(d), id);
}
fn H(uv: vec2f) -> f32 {
  let wq = uv + .11 * (vec2f(tf(uv, 3., 4), tf(uv + .5, 3., 4)) - .5);
  let f = tf(wq, 3., 8);
  let r1 = 1. - abs(tf(wq + 1.7, 5., 6) * 2. - 1.);
  let cr = min(abs(tf(wq + 4.1, 4., 5) * 2. - 1.) * 7., 1.);
  let cr2 = min(abs(tf(wq.yx + 2.3, 9., 4) * 2. - 1.) * 9., 1.);
  let pt = tw(wq * 29., 29.);
  let pit = (1. - ss(.0, .34, pt.x)) * step(.62, pt.z);
  return f * .50 + r1 * r1 * .24 + cr * cr2 * .26 - pit * .07;
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy / 1024.; let e = 1. / 1024.;
  let h = H(uv);
  let gx = H(uv + vec2f(e, 0.)) - H(uv - vec2f(e, 0.)); let gy = H(uv + vec2f(0., e)) - H(uv - vec2f(0., e));
  let s = clamp(vec2f(gx, gy) * 1024. * .5 * .075, vec2f(-1.), vec2f(1.));
  return vec4f(-s * .5 + .5, h, tf(uv + 3.7, 3., 5));
}
`;

// blit / mip / bloom chain
const W_BLIT = W_FS + /*wgsl*/`
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var s: sampler;
fn uvOf(fc: vec4f, k: f32) -> vec2f { return fc.xy * k / vec2f(textureDimensions(t)); }
@fragment fn fsMip(@builtin(position) fc: vec4f) -> @location(0) vec4f { return textureSampleLevel(t, s, uvOf(fc, 2.), 0.); }
fn kar(c: vec3f) -> vec4f { let w = 1. / (1. + max(c.r, max(c.g, c.b))); return vec4f(c * w, w); }
@fragment fn fsDown0(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = uvOf(fc, 2.); let e = 1. / vec2f(textureDimensions(t));
  let a = kar(min(textureSampleLevel(t, s, uv + e * vec2f(-1., -1.), 0.).rgb, vec3f(24.)));
  let b = kar(min(textureSampleLevel(t, s, uv + e * vec2f(1., -1.), 0.).rgb, vec3f(24.)));
  let c = kar(min(textureSampleLevel(t, s, uv + e * vec2f(-1., 1.), 0.).rgb, vec3f(24.)));
  let d = kar(min(textureSampleLevel(t, s, uv + e * vec2f(1., 1.), 0.).rgb, vec3f(24.)));
  let m = a + b + c + d;
  return vec4f(m.rgb / m.a, 1.);
}
@fragment fn fsDown(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = uvOf(fc, 2.); let e = 1. / vec2f(textureDimensions(t));
  return (textureSampleLevel(t, s, uv + e * vec2f(-1., -1.), 0.) + textureSampleLevel(t, s, uv + e * vec2f(1., -1.), 0.)
        + textureSampleLevel(t, s, uv + e * vec2f(-1., 1.), 0.) + textureSampleLevel(t, s, uv + e * vec2f(1., 1.), 0.)) * .25;
}
@fragment fn fsUp(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = uvOf(fc, .5); let e = .75 / vec2f(textureDimensions(t));
  return (textureSampleLevel(t, s, uv + e * vec2f(-1., -1.), 0.) + textureSampleLevel(t, s, uv + e * vec2f(1., -1.), 0.)
        + textureSampleLevel(t, s, uv + e * vec2f(-1., 1.), 0.) + textureSampleLevel(t, s, uv + e * vec2f(1., 1.), 0.)) * .25;
}
`;

// ---------------------------------------------------------------- shared scene code
// Light: the sun (sunc) over the sea, the sky (skyc), thin sea haze and a little mist that pools over the marsh.
// g.mis.w says how warm the light is: 1 at sunrise and sunset, when the sun is low and golden, less as it climbs
// and the day turns clear and blue.
const S_G = S_SS + /*wgsl*/`
struct G { vp: mat4x4f, sm: mat4x4f, cam: vec4f, right: vec4f, up: vec4f, fwd: vec4f, sun: vec4f, res: vec4f, mis: vec4f, fogp: vec4f, wind: vec4f, hole: vec4f, ball: vec4f, th: vec4f, lake: vec4f, wx: vec4f };
// g.th is the course's weather: x how much cloud, y how grey and cool the light, z how dry the turf
// g.wx is the weather of the day: x how hard it rains, y how overcast (the sun all but gone, the light from the whole sky), z how wet the ground
fn grey(c: vec3f, k: f32) -> vec3f { let l = dot(c, vec3f(.3, .5, .2)); return mix(c, vec3f(l) * vec3f(.86, .94, 1.06), k); }
fn sunc() -> vec3f { return grey(mix(vec3f(4.3, 3.9, 3.4), vec3f(4.8, 2.9, 1.3), g.mis.w), g.th.y * .55) * (1. - .3 * g.th.y) * (1. - .82 * g.wx.y); }
const TAU = 6.2831853;
const LOW = ${LV > 1};
const FA = .0005;
const FB = .0045;
const FH = 2.2;
const FTOP = 110.;
const WTOP = .27;
fn sat(x: f32) -> f32 { return clamp(x, 0., 1.); }
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(.06711056, .00583715)))); }
fn hs(x: f32) -> f32 { return fract(sin(x * 127.1) * 43758.5453); }
fn fin(c: vec3f) -> vec4f { return vec4f(min(max(c, vec3f(0.)), vec3f(40.)), 1.); }
fn azi(rd: vec3f, sun: vec3f) -> f32 { return .5 + .5 * dot(normalize(rd.xz + vec2f(1e-5, 0.)), normalize(sun.xz)); }
// the sky without sun or clouds. Low sun: gold towards it, rose and lavender away from it, deep blue overhead.
// High sun: pale at the horizon, clear blue above
fn skyc(rd: vec3f, sun: vec3f) -> vec3f {
  let y = sat(rd.y); let a = azi(rd, sun); let gl = a * a * a; let w = g.mis.w;
  let hz = mix(mix(vec3f(.72, .84, 1.02), vec3f(.40, .40, .52), w), mix(vec3f(1.05, 1.02, .95), vec3f(1.6, .82, .34), w), gl);
  let md = mix(mix(vec3f(.24, .44, .88), vec3f(.13, .26, .58), w), mix(vec3f(.44, .58, .92), vec3f(.50, .42, .44), w), gl * .7);
  return grey(mix(mix(hz, md, ss(0., .24, y)), mix(vec3f(.075, .21, .62), vec3f(.04, .115, .38), w), ss(.1, .85, y)), g.th.y * .7) * (1. - .18 * g.th.y) * (1. - .38 * g.wx.y);   // (and darker under a lid of cloud)
}
// haze density at height y, and its optical depth along a ray
fn fdens(y: f32) -> f32 { return (FA + FB * exp(min((g.fogp.x - y) / FH, 2.5))) * g.fogp.y; }
fn ftau(ro: vec3f, rd: vec3f, d: f32) -> f32 {
  let a = rd.y / FH;
  var i = d; if (abs(a) > 1e-5) { i = (1. - exp(min(-a * d, 40.))) / a; }
  return (FA * d + FB * exp(min((g.fogp.x - ro.y) / FH, 2.5)) * i) * g.fogp.y;
}
// colour of the skylight the haze scatters towards the eye (the sun's share is added by the light shaft pass)
fn fogc(rd: vec3f) -> vec3f { let a = azi(rd, g.sun.xyz); let w = g.mis.w; return grey(mix(mix(vec3f(.50, .60, .78), vec3f(.27, .32, .46), w), mix(vec3f(.82, .82, .80), vec3f(.60, .40, .24), w), a * a * a) * (1. + .3 * sat(rd.y)), g.th.y * .7) * (1. - .15 * g.th.y) * (1. - .32 * g.wx.y); }
// how strongly haze throws sunlight forward
fn phase(mu: f32) -> f32 { let k = 1.4 - 1.25 * mu; return .06 + .10 / (k * sqrt(k)); }
`;

const S_B = S_G + /*wgsl*/`
@group(0) @binding(0) var<uniform> g: G;
@group(0) @binding(1) var sR: sampler;
@group(0) @binding(2) var sC: sampler;
@group(0) @binding(3) var sS: sampler_comparison;
@group(0) @binding(4) var tSh: texture_depth_2d;
@group(0) @binding(5) var tD: texture_2d<f32>;
@group(0) @binding(6) var tM: texture_2d<f32>;
@group(0) @binding(7) var tC: texture_2d<f32>;
fn shUV(p: vec3f) -> vec3f { let s = g.sm * vec4f(p, 1.); return vec3f(s.x * .5 + .5, .5 - s.y * .5, s.z - .0005); }
fn shadow1(p: vec3f) -> f32 { let s = shUV(p); return textureSampleCompareLevel(tSh, sS, s.xy, s.z); }
fn shadow4(p: vec3f) -> f32 {
  let s = shUV(p); let e = 1.6 / ${SHADOW}.;
  return (textureSampleCompareLevel(tSh, sS, s.xy + vec2f(-e, -e), s.z) + textureSampleCompareLevel(tSh, sS, s.xy + vec2f(e, -e), s.z)
        + textureSampleCompareLevel(tSh, sS, s.xy + vec2f(-e, e), s.z) + textureSampleCompareLevel(tSh, sS, s.xy + vec2f(e, e), s.z)) * .25;
}
fn shadow9(p: vec3f) -> f32 {
  if (LOW) { return shadow1(p); }
  let s = shUV(p); let e = 1.9 / ${SHADOW}.; var a = 0.;
  for (var x = -1; x <= 1; x++) { for (var y = -1; y <= 1; y++) { a += textureSampleCompareLevel(tSh, sS, s.xy + vec2f(f32(x), f32(y)) * e, s.z); } }
  return a / 9.;
}
// ground map: r canopy cover, g marsh, b natural sand, a how open the water is to the sea
fn gmap(p: vec3f) -> vec4f { return textureSampleLevel(tM, sC, p.xz / 480. + .5, 0.); }
// course map: r ground height, then distances into the green, the mown turf and the bunkers (metres, > 0 inside)
fn cmap(p: vec2f) -> vec4f { return textureSampleLevel(tC, sC, p / 480. + .5, 0.); }
// share of the skylight that reaches a point: less under a tree, all of it above the crowns
fn open(p: vec3f) -> f32 { return mix(1. - .6 * gmap(p).r, 1., ss(4., 14., p.y - cmap(p.xz).r)); }
fn amb(n: vec3f, o: f32) -> vec3f {
  let up = n.y * .5 + .5; let sd = sat(dot(n.xz, normalize(g.sun.xz)) * .5 + .5);
  let w = g.mis.w; let sky = mix(mix(vec3f(.27, .38, .62), vec3f(.20, .29, .50), w), mix(vec3f(.50, .52, .56), vec3f(.60, .44, .30), w), sd * sd * (1. - .5 * up));
  let a = mix(vec3f(.085, .075, .052), sky, up * up * (3. - 2. * up)) * o * (1. + .95 * g.th.w);   // (more light gets about in a bright forest)
  // under cloud the light comes from the whole sky: more of it, and grey
  return mix(a, vec3f(dot(a, vec3f(.3, .5, .2))) * vec3f(.92, .98, 1.06), g.wx.y * .8) * (1. + .65 * g.wx.y);
}
fn fog(c: vec3f, wp: vec3f) -> vec3f {
  let v = wp - g.cam.xyz; let d = length(v); let rd = v / d;
  let T = exp(-ftau(g.cam.xyz, rd, d));
  return c * T + fogc(rd) * (1. - T);
}
fn qrot(q: vec4f, v: vec3f) -> vec3f { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
// trees lean and rock with the wind; h = height above the foot
fn tsway(b: vec3f, h: f32) -> vec3f {
  let t = g.cam.w; let ph = b.x * .13 + b.z * .17; let k = max(h, 0.) / 20.;
  return vec3f(g.wind.x, 0., g.wind.y) * (k * k * g.wind.z * .32 * (.5 + .6 * sin(t * .9 + ph) + .25 * sin(t * 1.7 + ph * 1.7)));
}
`;
// clouds: sunlit heaps low over the horizon and high streaks, both catching the evening light. rgb + cover
const S_SKY = S_NZ + /*wgsl*/`
// inland: blue ridges along the horizon, one behind another and paler with distance. Below them, the haze of the valley
fn ridges(c0: vec3f, rd: vec3f) -> vec3f {
  var c = c0; let hx = normalize(rd.xz + vec2f(1e-5, 0.)); let fc = fogc(rd); let sd = g.fogp.z;
  for (var k = 0; k < 3; k++) { let f = f32(k);
    // (g.lake.w: how high the far country stands. Mountains at 1; a low line of woods at a tenth of that)
    let h = (.095 - .030 * f + (.19 - .035 * f) * (fbm(vec3f(hx * (2.3 + f * 1.6), sd + f * 9.), 4) - .5)) * g.lake.w + .0035 * vn(vec3f(hx * (36. + 30. * f), f));
    c = mix(c, mix(fc, vec3f(.030, .058, .080), .20 + .21 * f), ss(h + .003, h, rd.y)); }
  return c;
}
fn clouds(rd: vec3f, sun: vec3f) -> vec4f {
  let q = rd.xz / (max(rd.y, 0.) + .11); let w = vec2f(g.cam.w * .0035, 0.); let sd = g.fogp.z;
  let d0 = fbm(vec3f(q * .5 + w, sd), 5);
  let d1 = fbm(vec3f(q.x * .8 + q.y * .25, q.y * 2.3 - q.x * .5, sd + 7.) + vec3f(w * .5, 0.), 4);
  let tc = g.th.x; let cu = ss(.56 - .22 * tc, .82 - .2 * tc, d0) * ss(.015, .14, rd.y); let ci = ss(.55 - .2 * tc, .9 - .2 * tc, d1) * ss(.06, .4, rd.y) * (.45 + .4 * tc);
  // thinner towards the sun means lit from there
  let d2 = fbm(vec3f((q + normalize(sun.xz) * .3) * .5 + w, sd), 3);
  let lit = sat(.55 + (d0 - d2) * 3.5); let a = azi(rd, sun); let a2 = a * a;
  let wm = g.mis.w;
  let warm = grey(mix(vec3f(1.5, 1.46, 1.4), mix(vec3f(.85, .60, .52), vec3f(2.0, 1.2, .62), a2), wm), g.th.y * .6);
  let cool = grey(mix(vec3f(.52, .58, .72), mix(vec3f(.26, .27, .40), vec3f(.55, .38, .38), a2), wm), g.th.y * .6) * (1. - .35 * g.th.y);
  let cc = max(cu, ci);
  return vec4f(mix(mix(cool, warm, lit), warm, .6 * ci / (cc + 1e-3)) * (1. - .45 * g.wx.y), cc * .88);
}
`;

// ---------------------------------------------------------------- ground
// Sand, marsh and rough come from the ground map; the green, its fringe, the mown turf and the bunkers are drawn
// from distances in the course map, so their edges stay crisp at any range.
const W_TERR = S_B + /*wgsl*/`
struct VO { @builtin(position) cp: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f };
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec4f) -> VO { var o: VO; o.cp = g.vp * vec4f(p, 1.); o.wp = p; o.n = n.xyz; return o; }
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let n0 = normalize(i.n); let dist = length(i.wp - g.cam.xyz); let p = i.wp.xz; let uv = p / 480. + .5;
  let gm = textureSample(tM, sC, uv); let cm = textureSample(tC, sC, uv);
  let A = textureSample(tD, sR, p * .043); let B = textureSample(tD, sR, p * .19 + .37); let C = textureSample(tD, sR, p * .83 + .11); let F = textureSample(tD, sR, p * 3.7);
  let fk = ss(9., 2., dist);
  let hgt = A.b * .45 + B.b * .35 + C.b * .2;
  // edges of the cut surfaces, a pixel soft
  let e = clamp(length(fwidth(p)), .02, 2.);
  let bunk = ss(-e, e, cm.a);
  let gr0 = ss(-e, e, cm.g); let fr0 = ss(-1.3 - e, -1.3 + e, cm.g);
  let turf = max(ss(-e, e, cm.b), fr0) * (1. - bunk) * ss(.05, .45, i.wp.y);
  // natural ground: rough grass, marsh mud and cordgrass, sand with a ragged edge
  var alb = mix(vec3f(.040, .066, .022), vec3f(.080, .094, .032), sat(B.a * 1.3 - .15)) * (.75 + .5 * A.b);
  // (on a dry course the rough bleaches to straw)
  // (g.th.z below zero is the opposite of dry: rough kept short and green, like a lawn)
  let dry = max(g.th.z, 0.); alb = mix(alb, vec3f(.118, .104, .048) * (.7 + .6 * B.a), dry * .6);
  alb = mix(alb, vec3f(.050, .098, .030) * (.8 + .4 * A.b) * (.9 + .2 * B.a), max(-g.th.z, 0.));
  alb *= mix(vec3f(1.), vec3f(.74, .92, .74), g.th.w * (1. - dry));   // (deeper green inland, unless the course is a dry one)
  // (inland the ground map's second channel is not marsh: it says how far into a stream this is)
  let inl = g.th.w; let sdw = mix(-9., (gm.g - .5) * 8., inl);
  alb = mix(alb, mix(vec3f(.060, .048, .034), vec3f(.125, .140, .046), sat(.35 + B.b * .9)), gm.g * (1. - inl));
  // inland: fallen leaves under the trees; gravel and wet stone along a stream
  alb = mix(alb, mix(vec3f(.060, .058, .055), vec3f(.185, .175, .160), C.b), ss(-1.5, -.3, sdw + (B.b - .5) * .8));
  let sd = ss(.38, .62, gm.b + (B.b - .5) * .4 + (C.a - .5) * .2);
  let sandc = mix(vec3f(.33, .265, .185), vec3f(.47, .40, .29), sat(A.a * .6 + C.b * .7 - .1));
  alb = mix(alb, sandc * mix(vec3f(1.), vec3f(.80, .75, .66), inl), sd);   // (inland sand is greyer than a beach)
  // inland: fallen leaves under the trees; over sand, pine straw, in drifts everywhere and thick under the pines
  alb = mix(alb, mix(vec3f(.070, .046, .024), vec3f(.150, .086, .030), B.a) * (.7 + .6 * A.b), inl * max(ss(.3, .75, gm.r) * .8 * (1. - .85 * max(-g.th.z, 0.)), sd * ss(.42, .66, A.a + (B.b - .5) * .5) * .7));   // (a lawn is raked)
  // bare rock where the ground is too steep to hold soil: cliffs and crags, banded like the strata they are cut from
  let rock = ss(.80, .64, n0.y) * (1. - sd);
  alb = mix(alb, mix(vec3f(.085, .082, .080), vec3f(.235, .220, .200), sat(.5 + .5 * sin(i.wp.y * 2.6 + A.b * 7.) * .7 + (B.b - .5))) * mix(vec3f(1.), vec3f(.52, .50, .47), g.th.w), rock);   // (mountain rock is dark)
  alb *= mix(.7 + .6 * hgt, .8 + .4 * hgt, sd) * mix(1., .6 + .8 * F.b, fk);
  // mown turf: broad stripes on the apron and the tee, a fine cross cut on the green
  let HD = g.hole.zw; let ac = dot(p, vec2f(-HD.y, HD.x)); let al = dot(p, HD);
  let s1 = ss(-.25, .25, sin(ac * 1.2566)) * 2. - 1.;
  let s2 = (ss(-.3, .3, sin((ac + al) * 1.11)) + ss(-.3, .3, sin((ac - al) * 1.11))) - 1.;
  let tex = .88 + .24 * C.b;
  alb = mix(alb, mix(mix(mix(vec3f(.040, .090, .028), vec3f(.064, .086, .036), dry * .7) * (1. + .13 * s1), mix(vec3f(.042, .095, .030), vec3f(.062, .088, .036), dry * .7), fr0) * tex, mix(vec3f(.052, .112, .040), vec3f(.060, .100, .042), dry * .6) * (1. + .07 * s2) * (.94 + .12 * C.b), gr0), turf);
  // on and round a green the turf is darker where it slopes, as close-mown grass looks when it tilts away from the
  // eye: that is what shows a crown, a shoulder or a bank for what it is
  alb *= mix(1., mix(.74, 1., ss(.985, .9995, n0.y)), turf * ss(-13., -8., cm.g));
  // bunkers: pale raked sand
  let rk = .5 + .5 * sin(p.x * 14. + sin(p.y * 1.7) * 2.5);
  alb = mix(alb, vec3f(.52, .47, .37) * (.85 + .2 * hgt + .1 * rk * fk), bunk);
  // wet by the water: the beach below the last wave, the banks of creek and lagoon; darker still under water
  let wet = ss(.40, .10, i.wp.y) * (1. - turf) * (1. - rock);
  alb *= mix(1., .5, wet) * mix(1., .55, ss(.0, -1.2, i.wp.y)) * (1. - .2 * g.wx.z);   // (and all of it darker in the rain)
  // the cup and its rim
  let hd = distance(p, g.hole.xy);
  alb = mix(alb, vec3f(.55), ss(.072, .064, hd) * .7); alb = mix(alb, vec3f(.003), ss(.058, .053, hd));
  let rough = mix(.5, .04, turf) * mix(1., .5, wet) * mix(1., .26, max(sd, bunk));
  // ripples the wind leaves in dry sand
  let wdir = normalize(g.wind.xy); let rp = dot(p, wdir) * 17. + (B.b - .5) * 7. + (A.b - .5) * 12.;
  let rip = ss(16., 3., dist) * sd * (1. - wet) * (1. - turf) * (1. - bunk);
  let sl = (A.rg - .5) * 1.2 + (B.rg - .5) * 1.1 + (C.rg - .5) * .9 * ss(50., 10., dist) + (F.rg - .5) * .8 * fk;
  let N = normalize(n0 + vec3f(sl.x, 0., sl.y) * 1.5 * rough * (1. + 1.5 * rock) + vec3f(wdir.x, 0., wdir.y) * (cos(rp) * .15 * rip));
  let L = g.sun.xyz; let V = normalize(g.cam.xyz - i.wp);
  // the ball's own small shadow
  let bs = 1. - .55 * ss(.11, .02, distance(p, g.ball.xz)) * ss(.6, .0, g.ball.y - i.wp.y);
  let E = sunc() * shadow9(i.wp + n0 * .12) * bs;
  let ndl = sat(dot(N, L)); let ndv = sat(dot(N, V));
  var c = alb * (E * ndl + amb(N, open(i.wp)) * mix(.5 + .5 * ss(.15, .6, hgt), 1., turf) * (.6 + .4 * bs));
  // sheen of cut grass against the light, glints on sand, and the sky mirrored in wet sand
  c += alb * E * pow(1. - ndv, 3.) * sat(dot(-V, L) * .5 + .5) * 1.2 * turf;
  c += E * pow(sat(dot(N, normalize(V + L))), 40.) * ndl * (.04 * sd + .7 * wet);
  var R = reflect(-V, N); R.y = abs(R.y) + .02;
  c = mix(c, skyc(normalize(R), L), max(wet, g.wx.z * mix(.10, .22, turf)) * (.03 + .97 * pow(1. - ndv, 5.)) * .75);   // (rain leaves a sheen, most on mown turf)
  // A mountain stream: water over its bed. It runs the way the ground falls, along the channel; the steeper the
  // bed, the whiter the water, and over a ledge it is drawn falling down the face
  if (sdw > -.4) {
    let wk = ss(-.12, .22, sdw + (C.b - .5) * .35);
    let tx = vec2f(1. / 512., 0.);
    let gs = vec2f(textureSampleLevel(tM, sC, uv + tx.xy, 0.).g - textureSampleLevel(tM, sC, uv - tx.xy, 0.).g, textureSampleLevel(tM, sC, uv + tx.yx, 0.).g - textureSampleLevel(tM, sC, uv - tx.yx, 0.).g);
    let nc = gs / max(length(gs), 1e-4) * ss(.002, .01, length(gs));
    var dn = n0.xz; dn -= nc * dot(dn, nc);
    let fl = dn / max(length(dn), 1e-3); let stp = length(n0.xz) / max(n0.y, .05); let fall = ss(.7, 1.6, stp);
    let spd = 1.1 + 2.2 * min(stp, 2.5); let tt = g.cam.w * .5; let p1 = fract(tt); let p2 = fract(tt + .5); let lod = clamp(log2(dist * .06), 0., 5.);
    let qa = p * .55; let adv = fl * spd * .9;
    let wv = mix(textureSampleLevel(tD, sR, qa - adv * p1, lod), textureSampleLevel(tD, sR, qa - adv * p2 + .37, lod), abs(p1 * 2. - 1.));
    let wf = textureSampleLevel(tD, sR, vec2f(dot(p, vec2f(-fl.y, fl.x)) * .9, i.wp.y * .2 + g.cam.w * .85), lod);
    let foam = sat(max(fall * (.5 + .7 * wf.b), ss(.16, .7, stp) * ss(.42, .7, wv.b + stp * .2)) + ss(.66, .82, wv.a) * .22);
    let Nw = normalize(n0 + vec3f(wv.r - .5, 0., wv.g - .5) * .7); let Fw = .02 + .98 * pow(1. - sat(dot(Nw, V)), 5.);
    var Rw = reflect(-V, Nw); Rw.y = abs(Rw.y) + .02;
    var wc = mix(c * vec3f(.50, .62, .56), skyc(normalize(Rw), L), Fw * .8) + E * pow(sat(dot(Nw, normalize(V + L))), 120.) * 2.;
    wc = mix(wc, (E * (.3 + .7 * ndl) + amb(n0, 1.)) * vec3f(.60, .64, .66), foam);
    c = mix(c, wc, wk);
  }
  // inland the land has no shore to end at: towards the edge of the map it is lost in the haze of the valley
  c = mix(c, mix(fogc(-V), vec3f(.030, .058, .080), .5), inl * ss(198., 239., max(abs(p.x), abs(p.y))) * ss(1., 7., i.wp.y));   // (not the shore of a lake)
  return fin(fog(c, i.wp));
}
`;

// ---------------------------------------------------------------- solid meshes (trunks, limbs, driftwood, the flagstick)
// materials: 1 palmetto trunk, 2 pine bark, 3 oak bark, 6 dead wood, 8 flagstick, 9 tee marker
const W_SOLID = S_B + /*wgsl*/`
struct VI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) a: vec4f, @location(3) b: vec4f, @location(4) c: vec4f };
struct VO { @builtin(position) cp: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) op: vec3f, @location(3) on: vec3f,
  @location(4) @interpolate(flat) m: vec4f, @location(5) @interpolate(flat) q: vec4f, @location(6) ao: f32 };
@vertex fn vs(i: VI) -> VO {
  var o: VO;
  var sc = i.a.w;
  // ground cover shrinks away at its draw distance
  if (i.c.z > 0. && g.res.x > 0.) { sc *= 1. - ss(i.c.z * .75, i.c.z, distance(i.a.xyz, g.cam.xyz) / g.mis.z); }
  // a level of detail that is only fading its foliage in or out (negative fade) draws no trunk
  if (i.c.w < 0.) { sc = 0.; }
  // Animals: the legs swing from the hip as one walks, and a deer lowers its neck from the shoulder to graze.
  // For them i.c.z is below zero and carries three numbers: the point in the stride (0..1), how long the stride
  // is (0..7) and how far down the head is (0..31). Which part a vertex belongs to is the value next to its normal
  var p = i.p; var nn = i.n.xyz; let mt = u32(i.c.y + .5) & 15u;
  if ((mt == 13u || mt == 14u) && i.c.z < 0.) {
    let v = -i.c.z - 1.; let hd = floor(v / 16.); let r = v - 16. * hd; let k = floor(r / 2.); let ph = r - 2. * k; let ax = i.n.w;
    if (mt == 14u && abs(ax - .4) < .05) {            // a deer's leg: the diagonal pairs move together
      let zf = select(-.4, .36, p.z > 0.); let a = sin((ph + select(0., .5, (p.x > 0.) == (p.z > 0.))) * TAU) * k / 7. * .6;
      let d = vec2f(p.y - .66, p.z - zf); p.y = .66 + d.x * cos(a) - d.y * sin(a); p.z = zf + d.x * sin(a) + d.y * cos(a);
    } else if (mt == 14u && (abs(ax - .9) < .04 || ax < .25)) {   // its neck, head, ears and antlers
      let a = hd / 31. * 2.; let c = cos(a); let s = sin(a); let d = vec2f(p.y - .86, p.z - .42);
      p.y = .86 + d.x * c - d.y * s; p.z = .42 + d.x * s + d.y * c; nn = vec3f(nn.x, nn.y * c - nn.z * s, nn.y * s + nn.z * c);
    } else if (mt == 13u && abs(ax - .3) < .04) {     // a peacock's leg
      let a = sin((ph + select(0., .5, p.x > 0.)) * TAU) * k / 7. * .6; let d = vec2f(p.y - .42, p.z);
      p.y = .42 + d.x * cos(a) - d.y * sin(a); p.z = d.x * sin(a) + d.y * cos(a);
    }
  }
  let l = qrot(i.b, p * sc);
  // (trees sway in the wind; things that were built, and animals, do not)
  let w = i.a.xyz + l + tsway(i.a.xyz, l.y) * select(1., 0., mt > 7u);
  o.cp = g.vp * vec4f(w, 1.); o.wp = w; o.n = qrot(i.b, nn); o.op = i.p * i.a.w; o.on = i.n.xyz;
  o.m = i.c; o.q = i.b; o.ao = i.n.w;
  return o;
}
struct TP { h: f32, c: f32, n: vec3f };
fn tri(p: vec3f, n: vec3f) -> TP {
  var w = pow(abs(n), vec3f(4.)); w /= (w.x + w.y + w.z);
  let x = textureSample(tD, sR, p.zy); let y = textureSample(tD, sR, p.xz); let z = textureSample(tD, sR, p.xy);
  var o: TP;
  o.h = x.b * w.x + y.b * w.y + z.b * w.z;
  o.c = x.a * w.x + y.a * w.y + z.a * w.z;
  let a = x.rg * 2. - 1.; let b = y.rg * 2. - 1.; let c = z.rg * 2. - 1.;
  o.n = vec3f(0., a.y, a.x) * w.x + vec3f(b.x, 0., b.y) * w.y + vec3f(c.x, c.y, 0.) * w.z;
  return o;
}
@fragment fn fs(i: VO, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  let mat = u32(i.m.y + .5) & 15u; let fl = select(-1., 1., ff);
  let on = normalize(i.on) * fl; let n0 = normalize(i.n) * fl;
  let dist = length(i.wp - g.cam.xyz);
  // texture space: bark is stretched up the trunk, grain along driftwood
  var S = vec3f(1.);
  if (mat == 2u) { S = vec3f(1., .3, 1.); } else if (mat == 3u) { S = vec3f(1.4, .28, 1.4); } else if (mat == 6u) { S = vec3f(1.6, .12, 1.6); }
  let tp = (i.op + i.m.x * 37.) * S;
  let A = tri(tp * .35, on); let B = tri(tp * 1.3, on); let C = tri(tp * 4.7, on);
  let hy = i.op.y;
  let hgt = A.h * .5 + B.h * .35 + C.h * .15;
  var alb = vec3f(.1); var bump = 1.4; var gloss = .05; var glow = 0.;
  if (mat == 11u) {           // a house: painted boards in one of a few colours, a dark roof, a brick chimney, windows in white frames
    let sh = fract(i.m.x * 7.31);
    var wall = vec3f(.56, .53, .44);
    if (sh > .22) { wall = vec3f(.40, .47, .52); } if (sh > .42) { wall = vec3f(.62, .62, .60); } if (sh > .64) { wall = vec3f(.36, .16, .11); } if (sh > .82) { wall = vec3f(.38, .43, .33); }
    alb = wall * (.9 + .1 * step(.14, fract(hy * 5.))) * (.9 + .15 * A.c);
    let isWall = step(.75, i.ao) * step(abs(on.y), .3);
    let u = select(i.op.x, i.op.z, abs(on.x) > abs(on.z)); let wu = abs(fract(u / 2.7 + .5) - .5) * 2.7; let wv = min(abs(hy - 1.55), abs(hy - 4.25));
    // (the front door takes the place of the middle window downstairs)
    let door = step(.5, on.z) * step(abs(i.op.x), .62) * step(hy, 2.15) * isWall; let nodoor = 1. - step(.5, on.z) * step(abs(i.op.x), 1.35) * step(hy, 2.9);
    let glass = step(wu, .5) * step(wv, .68) * isWall * nodoor * step(.035, wu) * step(.035, wv);
    alb = mix(alb, vec3f(.66, .66, .63), step(wu, .64) * step(wv, .82) * isWall * nodoor);
    alb = mix(alb, vec3f(.025, .035, .045), glass);
    alb = mix(alb, mix(vec3f(.20, .03, .03), vec3f(.03, .07, .16), step(.5, fract(i.m.x * 11.3))), door);
    alb = mix(alb, mix(vec3f(.055, .05, .048), vec3f(.115, .085, .07), fract(i.m.x * 3.7)) * (.75 + .5 * B.h), step(i.ao, .75) * step(.35, i.ao));
    alb = mix(alb, vec3f(.26, .11, .075) * (.7 + .5 * B.h), step(i.ao, .35));
    // (towards evening some of the windows are lit)
    glow = glass * g.mis.w * .55 * step(.62, hs(floor(u / 2.7 + .5) * 3.1 + floor(hy / 2.8) * 7.7 + i.m.x * 91.)) * (.6 + .4 * ss(.7, .0, wv));
    bump = .25; gloss = mix(.04, .7, glass);
  } else if (mat == 12u) {    // old masonry: red sandstone, grey where it has weathered and on the domes, a dark pointed arch in each wall
    let u = select(i.op.x, i.op.z, abs(on.x) > abs(on.z));
    // the walls are laid in courses of blocks, each its own shade of red, a few of them grey; the domes are plastered
    let row = floor(hy / .46); let bu = u / .95 + row * .5; let bt = hs(floor(bu) * 1.7 + row * 5.3 + i.m.x * 9.); let wallk = step(abs(on.y), .5) * step(.65, i.ao);
    let red = mix(vec3f(.15, .062, .040), vec3f(.31, .140, .085), bt) * (.85 + .3 * hgt);
    let grey = mix(vec3f(.15, .14, .12), vec3f(.33, .31, .27), hgt) * (.85 + .3 * bt);
    alb = mix(grey, mix(red, grey * .8, step(.86, hs(bt * 91.7))), wallk);
    alb *= mix(1., mix(.5, 1., step(.05, fract(bu)) * step(.09, fract(hy / .46))), wallk);
    alb *= 1. - .45 * ss(.35, .8, hs(floor(atan2(i.op.z, i.op.x) * 9.) + i.m.x) * (1. - wallk)) * ss(.9, .2, on.y) * (.5 + .5 * hgt);   // rain streaks down the dome
    let hw = 1.45 * (1. - pow(sat((hy - 2.4) / 2.1), 1.7));
    alb = mix(alb, vec3f(.010, .009, .009), step(abs(u), hw) * step(hy, 4.5) * step(.15, hy) * step(.9, i.ao) * step(abs(on.y), .3));
    bump = 1.7;
  } else if (mat == 13u) {    // a peacock: blue neck and breast, a green train, grey legs
    alb = mix(vec3f(.10, .09, .08), mix(vec3f(.03, .15, .07) * (.6 + .9 * B.h), vec3f(.010, .055, .33), ss(.7, .9, i.ao)), ss(.35, .5, i.ao)); bump = .3; gloss = .55;
  } else if (mat == 14u) {    // a spotted deer: tawny with white spots, pale underneath, darker legs, antlers the colour of bone
    alb = mix(vec3f(.24, .14, .070), vec3f(.35, .22, .115), A.c);
    alb = mix(alb, vec3f(.60, .56, .48), ss(.60, .68, C.c) * ss(.8, .95, i.ao) * ss(-.3, .1, on.y));
    alb = mix(alb, vec3f(.50, .46, .40), ss(-.25, -.75, on.y) * step(.75, i.ao));
    alb *= mix(.7, 1., ss(.4, .75, i.ao)); alb = mix(vec3f(.32, .28, .22), alb, ss(.25, .35, i.ao)); bump = .3;
  } else if (mat == 1u) {     // palmetto: a lattice of old leaf bases, grey-brown
    let an = atan2(i.op.z, i.op.x) / TAU * 9.;
    let gr = min(abs(fract(an + hy * 2.3) - .5), abs(fract(an - hy * 2.3) - .5));
    alb = mix(vec3f(.055, .044, .034), vec3f(.26, .215, .16), ss(.03, .22, gr)) * (.65 + .6 * A.c) * (.8 + .4 * B.h);
    bump = .9;
  } else if (mat == 2u) {     // pine: grey plates below, orange and flaky above
    let up = ss(6., 11., hy + A.c * 4.);
    alb = mix(mix(vec3f(.060, .047, .040), vec3f(.21, .16, .125), ss(.3, .75, B.h)), mix(vec3f(.21, .085, .035), vec3f(.48, .24, .10), ss(.3, .8, B.h)), up);
  } else if (mat == 3u) {     // live oak: dark and deeply furrowed, pale lichen in patches
    alb = mix(vec3f(.040, .034, .029), vec3f(.19, .16, .13), ss(.25, .8, B.h)) * (.7 + .5 * A.c);
    alb = mix(alb, vec3f(.30, .32, .27), ss(.6, .75, C.c * .5 + A.c * .6) * .4);
    bump = 1.7;
  } else if (mat == 6u) {     // driftwood: bleached silver, rings on a broken face
    alb = mix(vec3f(.15, .135, .12), vec3f(.52, .49, .44), ss(.2, .8, B.h)) * (.7 + .5 * A.c);
    let rg = .5 + .5 * sin(length(i.op.xz) * 55. + A.c * 6.);
    alb = mix(alb, mix(vec3f(.22, .17, .12), vec3f(.40, .32, .22), rg), ss(.75, .9, abs(on.y)));
  } else if (mat == 5u) {     // stone: a dry wall, grey with lichen
    alb = mix(vec3f(.085, .09, .095), vec3f(.27, .26, .24), sat(A.c * 1.5 - .25)) * (.5 + .9 * hgt);
    alb = mix(alb, vec3f(.34, .36, .30) * (.6 + .5 * C.h), ss(.58, .7, B.c * .6 + C.c * .5) * .45); bump = 1.8;
  } else if (mat == 10u) {    // the lighthouse: a white tower with two red bands, a dark lantern at the top
    alb = mix(vec3f(.74, .74, .70), vec3f(.52, .05, .04), step(.5, fract(hy / 8.4 + .28))) * (.9 + .15 * B.h);
    alb = mix(alb, vec3f(.03, .035, .04), step(20.3, hy) * step(hy, 22.4)); bump = .15; gloss = .15;
  } else if (mat == 8u) {     // flagstick: white with red bands
    alb = mix(vec3f(.80, .80, .76), vec3f(.60, .035, .03), step(.5, fract(hy * 1.45 + .2))); bump = 0.; gloss = .35;
  } else {                    // tee markers
    alb = vec3f(.035, .14, .50); bump = 0.; gloss = .5;
  }
  let N = normalize(qrot(i.q, normalize(on + (A.n * .5 + B.n * .8 + C.n * .5 * ss(40., 8., dist)) * bump)));
  let L = g.sun.xyz; let V = normalize(g.cam.xyz - i.wp);
  let E = sunc() * shadow9(i.wp + n0 * .15);
  let ndl = sat(dot(N, L));
  let ao = select(i.ao * i.ao, 1., mat > 7u);
  var c = alb * (E * ndl + amb(N, open(i.wp)) * ao * mix(.4 + .6 * ss(.15, .6, hgt), 1., step(7.5, f32(mat))));
  c += E * pow(sat(dot(N, normalize(V + L))), 24.) * ndl * gloss + vec3f(1.5, .95, .42) * glow;
  return fin(fog(c, i.wp));
}
`;

// ---------------------------------------------------------------- foliage cards (fronds, leaves, grasses, the flag)
// kinds: 1 oak leaves, 3 turf grass, 4 flower, 5 pine tuft, 6 myrtle leaves, 7 palmetto fan, 9 sea oats,
// 10 dune grass, 11 cordgrass, 12 flag
const W_CARD = S_B + S_NZ + /*wgsl*/`
struct VI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) t: vec4f, @location(3) a: vec4f, @location(4) b: vec4f, @location(5) c: vec4f };
struct VO { @builtin(position) cp: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) ao: f32,
  @location(4) @interpolate(flat) m: vec4f, @location(5) @interpolate(flat) rn: f32 };
@vertex fn vs(i: VI) -> VO {
  var o: VO; var sc = i.a.w; let t = g.cam.w;
  if (i.c.z > 0. && g.res.x > 0.) { sc *= 1. - ss(i.c.z * .75, i.c.z, distance(i.a.xyz, g.cam.xyz) / g.mis.z); }
  let l = qrot(i.b, i.p * sc);
  var w = i.a.xyz + l + tsway(i.a.xyz, l.y);
  let nw = qrot(i.b, i.n.xyz);
  // fronds nod, leaves flutter, grass bows to the gusts
  let k = i.n.w * g.wind.z; let ph = i.a.x * .7 + i.a.z * .9 + i.t.w * 6.;
  w += vec3f(g.wind.x, -.3, g.wind.y) * (k * .10 * (sin(t * 1.3 + ph + l.y * .4) + .4 * sin(t * 2.9 + ph * 2.1 + w.x * .8)));
  w += vec3f(sin(t * 3.7 + ph * 5. + w.z * 2.), sin(t * 4.3 + ph * 3.), cos(t * 3.1 + ph * 4. + w.x * 2.)) * (k * .022);
  // the flag ripples along its length
  if ((u32(i.c.y + .5) >> 4u) == 12u) { w += nw * (sin(t * 8. - i.t.y * 6.) * .07 + sin(t * 5.3 - i.t.y * 3.) * .05) * i.t.y * (.4 + g.wind.z); }
  o.cp = g.vp * vec4f(w, 1.); o.wp = w; o.n = nw; o.uv = i.t.xy; o.ao = i.t.z; o.m = i.c; o.rn = i.t.w;
  return o;
}
// soft threshold: 1 where x < e, across a band w wide
fn st(e: f32, x: f32, w: f32) -> f32 { return sat((e - x) / w + .5); }
// one leaf in each cell of a grid; returns coverage and a tone
fn leaf(p: vec2f, sd: f32, lim: f32, e: f32) -> vec2f {
  let c = floor(p); let f = fract(p) - .5;
  if (min(c.x, c.y) < 0. || max(c.x, c.y) > lim) { return vec2f(0.); }
  let h = h33(vec3f(c, sd));
  let an = h.x * TAU; let cs = cos(an); let sn = sin(an);
  let d = f - (h.yz - .5) * .16;
  let q = vec2f(cs * d.x + sn * d.y, cs * d.y - sn * d.x);
  let sz = .72 + .4 * h.z;   // leaves differ in size
  let wd = (.25 * (1. - .5 * ss(-.1, .42, q.x)) + .02) * sz;
  let k = (q.x * q.x) / (.1764 * sz * sz) + (q.y * q.y) / (wd * wd);
  return vec2f(st(1., k, e * 9.) * step(.1, fract(h.z * 7.3)), .55 + .45 * h.z - .22 * ss(.035, 0., abs(q.y)));
}
// the shape drawn on a card: coverage and a tone that varies across it. px = size of a pixel in pattern units
fn pat(kind: u32, uv: vec2f, r: f32, px: f32) -> vec2f {
  let x = abs(uv.x - .5) * 2.; let v = uv.y;
  if (kind == 18u || (kind == 17u && r > .99)) { return vec2f(ss(1., .4, length((uv - .5) * 2.)) * .95, 0.); }   // the shadow under an animal: a soft dark oval
  if (kind == 1u || kind == 6u || kind == 13u || kind == 14u || kind == 16u) {   // sprays of leaves: two overlapping layers
    let n = select(6., 4., kind != 1u && kind != 14u && kind != 16u);
    let a = leaf(uv * n, r * 91. + 1., n - 1., px * n); let b = leaf(uv * n - .5, r * 57. + 2., n - 2., px * n);
    return vec2f(max(a.x, b.x), select(b.y, a.y, a.x >= b.x));
  } else if (kind == 7u) {     // palmetto fan: pleated leaflets spreading from the end of the stalk, split towards their tips
    let q = vec2f(uv.x - .5, (v - .04) * .52); let rad = length(q) / .5; let an = atan2(q.x, q.y);
    let a = an * 9.5 + r * 5.; let f = abs(fract(a) - .5) * 2.;
    let len = .80 + .20 * hs(floor(a) * 1.3 + r * 17.) - .30 * pow(abs(an) / 1.5, 3.);
    let wd = mix(.98, .16, ss(.42, 1., rad / len));
    return vec2f(st(wd, f, px * 30. / max(rad, .15)) * st(len, rad, px * 3.) * st(1.5, abs(an), .05), .50 + .5 * (1. - f) * (.6 + .4 * rad));
  } else if (kind == 4u) {     // flower: stem below, a ring of petals above
    if (v < .5) { return vec2f(1., 0.); }
    let q = vec2f(uv.x - .5, (v - .75) * 2.) * 2.; let an = atan2(q.y, q.x);
    return vec2f(st(.62 + .34 * cos(an * 5. + r * 6.), length(q), px * 4.), 1. - .5 * length(q));
  } else if (kind == 5u || kind == 15u) {     // pine tuft: needles bursting from the twig end
    let q = uv * 2. - 1.; let rad = length(q); let a = atan2(q.y, q.x) / TAU * 46. + r * 5.;
    let id = floor(a); let f = abs(fract(a) - .5);
    let len = .55 + .45 * hs(id * 1.7 + r * 31.);
    return vec2f(st(min(.33 / max(rad, .05), .5), f, px * 7. / max(rad, .1)) * st(len, rad, px * 2.), .5 + .5 * rad);
  } else if (kind == 17u) {    // a peacock's fan: a half circle of feathers with a scalloped edge
    let q = vec2f((uv.x - .5) * 2., v); let rad = length(q); let an = atan2(q.x, q.y);
    return vec2f(st(.97, rad + .05 * abs(fract(an * 7.) - .5), px * 3.) * step(.1, rad), rad);
  } else if (kind == 9u) {     // sea oats: blades and stems below, the flat nodding seed head above
    if (v < .5) { return vec2f(1., v * 2.); }
    let w = (v - .5) * 2.; let zz = abs(fract(w * 6. + r * 3.) - .5) * 2.;
    let wd = pow(max(sin(3.14159 * pow(w, .7)), 0.), .7) * (.62 + .38 * zz);
    return vec2f(st(wd, x, px * 3.), .65 + .35 * zz);
  }
  return vec2f(1., v);         // a blade of grass, or the flag: the strip itself is the shape
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let px = max(max(fwidth(i.uv.x), fwidth(i.uv.y)), 1e-4);
  let kind = u32(i.m.y + .5) >> 4u; let sd = i.m.x; let v = i.uv.y;
  let pt = pat(kind, i.uv, i.rn, px);
  if (kind == 18u || (kind == 17u && i.rn > .99)) {   // (the shadow: no light on it, and only as dark as the sun is strong)
    let a = pt.x * abs(i.m.w) * sat(g.sun.y * 5.) * (1. - .6 * g.th.y) * (.3 + .7 * shadow4(i.wp + vec3f(0., .3, 0.)));   // (fainter where a tree already shades the ground)
    // (stippled: a share of its pixels drawn dark, the rest left alone, so it looks the same on every graphics card)
    if (ign(i.cp.xy) >= a) { discard; }
    return vec4f(fog(vec3f(.004, .007, .005), i.wp), 1.);
  }
  var alb = vec3f(0.); var tk = 1.;
  if (kind == 1u) { alb = mix(vec3f(.024, .054, .017), vec3f(.062, .100, .028), pt.y); tk = .6; }   // live oak: dark, leathery
  else if (kind == 3u) { alb = mix(vec3f(.040, .090, .022), vec3f(.130, .165, .048), v * v) * (.7 + .6 * hs(i.rn * 7.)); tk = .8; }
  else if (kind == 4u) {       // dune flowers: yellow, white, or a few pink
    let h = fract(sd * 3.7); var fc = vec3f(.62, .44, .05);
    if (h > .5) { fc = vec3f(.56, .55, .48); } if (h > .85) { fc = vec3f(.55, .16, .28); }
    alb = mix(vec3f(.06, .11, .035), fc * (.6 + .4 * pt.y), step(.5, v)); tk = .7;
  }
  else if (kind == 5u) { alb = mix(vec3f(.030, .060, .026), vec3f(.070, .110, .038), pt.y); tk = .5; }
  else if (kind == 15u) { alb = mix(vec3f(.020, .046, .028), vec3f(.050, .092, .046), pt.y); tk = .4; }   // hemlock: dark, blue-green
  else if (kind == 17u) {      // the fan: green vanes with a darker shaft down each feather, and three staggered rows of eyes
    let q = vec2f((i.uv.x - .5) * 2., v); let rad = length(q); let an = atan2(q.x, q.y);
    var fc = mix(vec3f(.010, .050, .026), vec3f(.034, .120, .044), .5 + .5 * cos((fract(an * 7.) - .5) * TAU)) * (.55 + .6 * rad);
    for (var r = 0; r < 3; r++) { let rr = .46 + .21 * f32(r); let d = length(vec2f((fract(an * 7. + .5 * f32(r)) - .5) / 7. * rr, rad - rr));
      fc = mix(fc, vec3f(.17, .11, .025), ss(.058, .046, d)); fc = mix(fc, vec3f(.008, .085, .12), ss(.040, .031, d)); fc = mix(fc, vec3f(.005, .008, .07), ss(.022, .015, d)); }
    alb = fc; tk = .2;
  }
  else if (kind == 16u) { alb = mix(vec3f(.030, .074, .020), vec3f(.092, .150, .036), pt.y) * mix(vec3f(1.), vec3f(1.12, 1.05, .8), fract(sd * 5.3)); tk = .9; }   // a shade tree in summer leaf: fresh green
  else if (kind == 14u) {      // a mountain hardwood in autumn: each tree its own colour, from green through gold and orange to red
    let h = fract(sd * 5.3) + (i.rn - .5) * .16;
    var lc = mix(vec3f(.050, .092, .024), vec3f(.330, .235, .030), ss(.24, .36, h));
    lc = mix(lc, vec3f(.330, .120, .020), ss(.52, .64, h)); lc = mix(lc, vec3f(.215, .036, .020), ss(.78, .88, h));
    alb = lc * (.55 + .6 * pt.y); tk = .95;
  }
  else if (kind == 6u) { alb = mix(vec3f(.042, .074, .026), vec3f(.092, .125, .042), pt.y); }
  else if (kind == 13u) {      // gorse: dark and spiny, in yellow flower
    alb = mix(vec3f(.028, .056, .022), vec3f(.064, .100, .034), pt.y);
    alb = mix(alb, vec3f(.60, .44, .035), step(.56, hs(floor(i.uv.x * 6.) + floor(i.uv.y * 6.) * 7.3 + i.rn * 31.))); tk = .6;
  }
  else if (kind == 7u) {       // palmetto: green fans, the oldest ones dry and brown
    alb = mix(vec3f(.030, .066, .020), vec3f(.082, .128, .038), pt.y);
    alb = mix(alb, mix(vec3f(.10, .075, .04), vec3f(.26, .19, .10), pt.y), step(.9, i.rn)); tk = .9;
  }
  else if (kind == 9u) {       // sea oats: straw-green blades, golden heads
    alb = mix(vec3f(.065, .088, .030), vec3f(.23, .21, .085), pt.y * pt.y) * (.75 + .5 * hs(i.rn * 7.));
    alb = mix(alb, vec3f(.27, .195, .085) * pt.y, step(.5, v)); tk = 1.;
  }
  else if (kind == 10u) { alb = mix(vec3f(.052, .080, .026), vec3f(.21, .195, .078), v * v) * (.7 + .6 * hs(i.rn * 7.)); }
  else if (kind == 11u) { alb = mix(vec3f(.040, .078, .022), vec3f(.20, .225, .062), v * v) * (.7 + .6 * hs(i.rn * 7.)); }
  else { alb = vec3f(.66, .030, .026) * (.8 + .2 * sin(i.uv.y * 9.)); tk = .6; }
  alb *= .75 + .5 * hs(sd * 13.7);
  let n = normalize(i.n); let V = normalize(g.cam.xyz - i.wp); let L = g.sun.xyz;
  let E = sunc() * shadow4(i.wp + L * .25);
  let ndl = dot(n, L); let dif = sat(ndl * .6 + .4);
  let o = open(i.wp) * i.ao;
  // lit side, light shining through from behind, skylight from above and a little from below
  var c = alb * (E * (dif * dif * .9 + (sat(-ndl) * .3 + pow(sat(dot(V, -L)), 4.) * .55) * vec3f(1.15, 1.05, .4) * tk) + amb(n, o) * 1.1 + amb(-n, o) * .35);
  c += E * pow(sat(dot(n, normalize(V + L))), 20.) * .04 * sat(ndl);
  // levels of detail cross-fade through the coverage (dithered where there is no anti-aliasing)
  // far away a leaf is smaller than a pixel: thicken it, so distant crowns stay solid
  var al = min(pt.x * (1. + 1.6 * ss(.012, .06, px)), 1.) * abs(i.m.w);
  if (LOW) { if (pt.x < .5 || ign(i.cp.xy) >= abs(i.m.w)) { discard; } al = 1.; } else if (al < .02) { discard; }
  return vec4f(min(max(fog(c, i.wp), vec3f(0.)), vec3f(40.)), al);
}
// shadow pass: the pattern only
@fragment fn fsS(i: VO) { if (pat(u32(i.m.y + .5) >> 4u, i.uv, i.rn, .02).x < .5) { discard; } }
`;

// ---------------------------------------------------------------- sky, drawn behind everything
const W_SKY = S_B + S_SKY + /*wgsl*/`
struct VO { @builtin(position) cp: vec4f, @location(0) rd: vec3f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  var o: VO; let p = vec2f(f32(i & 1u), f32(i >> 1u)) * 2. - 1.;
  o.rd = g.fwd.xyz + g.right.xyz * (p.x * g.right.w) + g.up.xyz * (p.y * g.up.w);
  o.cp = vec4f(p, 1e-7, 1.);
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let rd = normalize(i.rd); let sun = g.sun.xyz;
  var c = skyc(rd, sun);
  let cl = clouds(rd, sun);
  c = mix(c, cl.rgb, cl.a);
  let mu = max(dot(rd, sun), 0.);
  c += sunc() * (ss(.99962, .99985, mu) * 12. + pow(mu, 900.) * .8 + pow(mu, 60.) * .1 + pow(mu, 8.) * .015) * (1. - .85 * cl.a) * (1. - g.wx.y);   // (no sun to be seen through a lid of cloud)
  // the far shore across the marsh: a low line of trees, none out to sea
  let hx = normalize(rd.xz + vec2f(1e-5, 0.)); let an = atan2(hx.y, hx.x); let cs = vec2f(cos(an), sin(an));
  let land = ss(-.15, .45, -hx.y) * (1. - g.th.w);
  let h1 = (.004 + .011 * fbm(vec3f(cs * 3.1, g.fogp.z + 3.), 3) + .0025 * vn(vec3f(cs * 120., 1.))) * land;
  let fc = fogc(rd);
  c = mix(c, mix(fc, vec3f(.05, .08, .07), .4), ss(h1 + .0012, h1, rd.y) * land);
  if (g.th.w > .5) { c = ridges(c, rd); }
  // haze along the view, up to where the air clears
  var d = 4000.; if (rd.y > 1e-4) { d = min(d, max(FTOP - g.cam.y, 0.) / rd.y); }
  let T = exp(-ftau(g.cam.xyz, rd, d));
  return fin(c * T + fc * (1. - T));
}
`;

// ---------------------------------------------------------------- water: the sea, the lagoon, the creeks and the river
// One sheet at the height of the highest wash. Where the water really stands, and how deep it is, is worked out per
// pixel from the ground height in the course map: the sea runs up the beach and back with each wave, breakers
// trail foam where the bottom shoals, and sheltered water lies still and mirrors the sky.
const W_WATER = S_B + S_SKY + /*wgsl*/`
struct VO { @builtin(position) cp: vec4f, @location(0) wp: vec3f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  var o: VO; let q = vec2f(f32(i & 1u), f32(i >> 1u)) * 2. - 1.;
  o.wp = vec3f(g.cam.x + q.x * 7000., WTOP, g.cam.z + q.y * 7000.); o.cp = g.vp * vec4f(o.wp, 1.);
  return o;
}
// water level at q: still where sheltered, washing up and down where open to the sea. ph = phase along the shore
fn lvl(ex: f32, ph: f32) -> f32 { let t = g.cam.w; return ex * (.115 + .105 * sin(t * .55 + ph) + .04 * sin(t * .93 + ph * 1.7)); }
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let t = g.cam.w; let v3 = g.cam.xyz - i.wp; let d = length(v3); let V = v3 / d;
  var q = i.wp.xz;
  var ph = textureSampleLevel(tD, sR, q * .0045, 0.).a * 11.;
  var ex = textureSampleLevel(tM, sC, q / 480. + .5, 0.).a;
  // the sheet is drawn at the top of the wash: follow the view ray down to where the water stands
  q -= V.xz * min((WTOP - lvl(ex, ph)) / max(V.y, .02), 10.);
  let gm = textureSampleLevel(tM, sC, q / 480. + .5, 0.); ex = gm.a;
  ph = textureSampleLevel(tD, sR, q * .0045, 0.).a * 11.;
  let lv = lvl(ex, ph);
  // (past the edge of the map the sea only gets deeper)
  // (inland there is no sea: a lake that reaches the edge of the map runs on, and land does not)
  let inl = g.th.w;
  let ob = max(abs(q.x), abs(q.y));
  var dep = lv - textureSampleLevel(tC, sC, q / 480. + .5, 0.).r + max(ob - 236., 0.) * .2 * (1. - inl);
  // (g.lake: the middle of the hole's lake and how far it reaches, so that off the map it keeps its shape)
  if (inl > .5) { dep = mix(dep, clamp((g.lake.z - distance(q, g.lake.xy)) * .2, -1., 6.), ss(231., 240., ob)); }
  if (dep <= 0.) { discard; }
  let wp = vec3f(q.x, lv, q.y);
  // ripples: the open sea is ruffled by the wind, sheltered water barely stirs
  let wd = vec2f(g.wind.x, g.wind.y);
  let a = textureSample(tD, sR, q * .037 - wd * t * .028).rg - .5;
  let b = textureSample(tD, sR, q * .13 - wd * t * .06 + .4).rg - .5;
  let c2 = textureSample(tD, sR, q * .47 - wd * t * .13).rg - .5;
  let c3 = textureSample(tD, sR, q * 1.9 - wd * t * .3 + .7);
  let s = (a * 1.1 + b * .9 + c2 * .6 + (c3.rg - .5) * .35) * mix(.09, .62 + .3 * g.th.y, ex);
  let N = normalize(vec3f(s.x, 1., s.y));
  var R = reflect(-V, N); R.y = abs(R.y) + .02; R = normalize(R);
  let F = (.02 + .98 * pow(1. - sat(dot(N, V)), 5.)) * mix(.8, 1., ex);
  // what the water mirrors: sky and cloud, or the dark of the trees where the mirrored ray runs into them
  let cl = clouds(R, g.sun.xyz);
  var sk = mix(skyc(R, g.sun.xyz), cl.rgb, cl.a * .85);
  if (inl > .5) { sk = ridges(sk, R); }      // a mountain lake mirrors the ridges
  var rf = sk * mix(vec3f(.62, .70, .80), vec3f(1.), max(ex, inl * .7));
  var R0 = reflect(-V, vec3f(0., 1., 0.)); R0.y = abs(R0.y) + .02;
  let wall = ss(.25, .7, textureSampleLevel(tM, sC, (q + R0.xz * (7. / max(R0.y, .12))) / 480. + .5, 0.).r) * ss(.45, .12, R0.y) * (1. - ex);
  rf = mix(rf, vec3f(.030, .046, .028), wall * .2);
  let sh = shadow1(wp);
  let mu = max(dot(R, g.sun.xyz), 0.);
  rf += sunc() * (pow(mu, 420.) * 22. + pow(mu, 48.) * .15) * (1. - wall) * (.25 + .75 * sh) * (1. - .7 * cl.a);
  let lit = sunc() * sh * .26 + amb(vec3f(0., 1., 0.), 1.);
  // the body of the water: clear green over the shallows, deep blue-green further out; brown in the creeks
  var body = mix(vec3f(.07, .24, .21), vec3f(.008, .05, .075), ss(0., 3.2, dep));
  body = mix(body, vec3f(.020, .050, .055), g.th.y * .65);   // a northern sea is grey-green
  body = mix(mix(vec3f(.060, .070, .038), vec3f(.016, .028, .022), ss(0., 1.5, dep)), body, ex);
  body = mix(body, mix(vec3f(.050, .135, .115), vec3f(.014, .070, .090), ss(0., 3.5, dep)), inl) * lit;   // clear and cold in the mountains
  let ab = 1. - exp(-dep * mix(2.6, 1.5, ex));
  // foam: a lace at the edge of the wash, and behind each breaker as it rolls in over the shoaling bottom
  let fb = fract(dep * .68 + t * .0875 + ph / TAU + .12);
  let lace = textureSample(tD, sR, q * .23 + vec2f(t * .013, 0.)).b;
  var fo = ss(0., .035, fb) * ss(.62, .03, fb) * ss(2.3, 1.3, dep) * ss(.02, .22, dep) * ss(.30, .62, lace + .5 * (1. - fb) - .25 * c3.b);
  fo = max(fo, ss(.085, .0, dep) * ss(.25, .6, lace + .3)) * ex;
  fo = max(fo, inl * ss(-3.4, -.6, (gm.g - .5) * 8.) * ss(.2, .6, lace + .25) * ss(1.1, .25, dep));   // white water where a stream comes down into a pool
  var col = rf * F + body * (1. - F) * ab; var al = F + (1. - F) * ab;
  col = mix(col, vec3f(.80, .82, .84) * lit * .8, fo); al = max(al, fo);
  let ed = ss(0., .025, dep); col *= ed; al *= ed;
  let rd = -V; let T = exp(-ftau(g.cam.xyz, rd, d));
  return vec4f(min(col * T + fogc(rd) * (1. - T) * al, vec3f(40.)), al);
}
`;

// ---------------------------------------------------------------- sprites: drifting motes (additive)
const W_SPR = S_B + /*wgsl*/`
struct VO { @builtin(position) cp: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) col: vec3f };
fn quad(i: u32) -> vec2f { return vec2f(f32(i & 1u), f32(i >> 1u)) * 2. - 1.; }
@vertex fn vsMote(@builtin(vertex_index) vi: u32, @location(0) a: vec4f) -> VO {
  var o: VO; let q = quad(vi); let t = g.cam.w; let B = 28.;
  var p = a.xyz * B + vec3f(g.wind.x, -.05, g.wind.y) * (t * .6) + .6 * vec3f(sin(t * .31 + a.x * 60.), sin(t * .23 + a.y * 50.), cos(t * .27 + a.z * 70.));
  p = g.cam.xyz + (fract((p - g.cam.xyz) / B + .5) - .5) * B;
  let v = p - g.cam.xyz; let d = length(v); let rd = v / d;
  let sz = .004 + .012 * a.w * a.w;
  let w = p + (g.right.xyz * q.x + g.up.xyz * q.y) * max(sz, d * .0012);
  o.cp = g.vp * vec4f(w, 1.); o.uv = q;
  let fade = ss(B * .5, B * .3, d) * ss(.4, 1.5, d) * min(1., sz / (d * .0012));
  let tw = .55 + .45 * sin(t * (2. + a.w * 5.) + a.x * 100.);
  // motes show where they drift through sunlight
  o.col = sunc() * shadow1(p) * phase(dot(rd, g.sun.xyz)) * 1.6 * (fade * tw * exp(-ftau(g.cam.xyz, rd, d)));
  return o;
}
@fragment fn fsMote(i: VO) -> @location(0) vec4f { let m = ss(1., .2, length(i.uv)); return vec4f(min(i.col * m * m, vec3f(8.)), 0.); }
// Rain: the same scattered points, each drawn as a thin streak along the way it falls (down, and slanted by the wind),
// in a box that goes along with the eye. Pale against the grey, and fainter the further off
@vertex fn vsRain(@builtin(vertex_index) vi: u32, @location(0) a: vec4f) -> VO {
  var o: VO; let q = quad(vi); let t = g.cam.w; let B = 20.;
  let fall = vec3f(g.wind.x * g.wind.z * 2.2, -(8.5 + 3. * a.w), g.wind.y * g.wind.z * 2.2);
  var p = a.xyz * B + fall * t;
  p = g.cam.xyz + (fract((p - g.cam.xyz) / B + .5) - .5) * B;
  let v = p - g.cam.xyz; let d = length(v); let rd = v / d; let fd = normalize(fall);
  let sd = normalize(cross(fd, rd));
  let w = p + fd * (q.y * (.22 + .2 * a.w)) + sd * (q.x * max(.004, d * .0011));
  o.cp = g.vp * vec4f(w, 1.); o.uv = q;
  o.col = fogc(rd) * (.5 * g.wx.x * ss(B * .5, B * .32, d) * ss(.3, 1.6, d));
  return o;
}
@fragment fn fsRain(i: VO) -> @location(0) vec4f { let m = (1. - abs(i.uv.x)) * (1. - i.uv.y * i.uv.y); return vec4f(i.col * m, 0.); }
`;

// ---------------------------------------------------------------- golf: the ball, lines drawn in the air, sea birds
const W_GOLF = S_B + /*wgsl*/`
struct VB { @builtin(position) cp: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) sh: f32 };
// the ball: a lit sphere drawn on a square that faces the eye, never smaller than a few pixels. a: centre + radius
@vertex fn vsBall(@builtin(vertex_index) vi: u32, @location(0) a: vec4f) -> VB {
  var o: VB; let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2. - 1.;
  let d = dot(a.xyz - g.cam.xyz, g.fwd.xyz);
  let r = max(a.w, d * g.up.w * g.res.w * 3.6);
  o.cp = g.vp * vec4f(a.xyz + (g.right.xyz * q.x + g.up.xyz * q.y) * r, 1.); o.uv = q; o.sh = shadow1(a.xyz);
  return o;
}
@fragment fn fsBall(i: VB) -> @location(0) vec4f {
  let rr = dot(i.uv, i.uv); if (rr > 1.) { discard; }
  let n = normalize(g.right.xyz * i.uv.x + g.up.xyz * i.uv.y - g.fwd.xyz * sqrt(1. - rr));
  let L = g.sun.xyz; let ndl = sat(dot(n, L) * .8 + .2);
  var c = vec3f(.82, .82, .80) * (sunc() * i.sh * ndl + amb(n, 1.) * 1.3);
  c += sunc() * i.sh * pow(sat(dot(n, normalize(L - g.fwd.xyz))), 60.) * .5;
  return fin(c);
}
// lines: the tracer behind the ball, the aiming arc, the ring where it should land. Built on the CPU as triangles;
// c = brightness, alpha, dash coordinate (dashed if >= 0)
struct VL { @builtin(position) cp: vec4f, @location(0) c: vec4f };
@vertex fn vsLine(@location(0) p: vec3f, @location(1) c: vec4f) -> VL { var o: VL; o.cp = g.vp * vec4f(p, 1.); o.c = c; return o; }
@fragment fn fsLine(i: VL) -> @location(0) vec4f {
  var a = i.c.y; if (i.c.z >= 0.) { a *= ss(.25, .35, abs(fract(i.c.z) - .5)); }
  return vec4f(vec3f(i.c.x) * a, a);
}
// birds: a body and two wings that hinge twice. p: x along the span (wing length 1), y up, z forward.
// a: position + wing length, b: heading, flap angle, bank, kind (0 gull, 1 pelican or hawk, 2 black kite)
struct VF { @builtin(position) cp: vec4f, @location(0) wp: vec3f, @location(1) @interpolate(flat) k: f32, @location(2) sp: f32 };
@vertex fn vsBird(@location(0) p: vec3f, @location(1) a: vec4f, @location(2) b: vec4f) -> VF {
  var o: VF; let s = abs(p.x); let sg = sign(p.x);
  // inner wing follows the stroke, the outer wing trails it and droops when gliding
  let f0 = b.y; let f1 = b.y * 1.15 - .42;
  let si = min(s, .42); let so = max(s - .42, 0.);
  var l = vec3f(sg * (cos(f0) * si + cos(f1) * so), p.y + sin(f0) * si + sin(f1) * so, p.z);
  // A kite: the wing is pushed forward to the wrist and swept back beyond it, and it has the forked tail, which it
  // twists one way and the other to steer. On every other bird the tail's points are drawn in to the end of the body
  let kite = b.w > 1.5; let tl = p.z < -.28 && (s > .01 || p.z < -.55);
  if (tl) { l = vec3f(0., 0., -.5); if (kite) { let tw = .5 * sin(g.cam.w * .8 + a.x * .31 + a.z * .17); l = vec3f(p.x * cos(tw) * 1.15, p.y + p.x * sin(tw), p.z); } }
  else if (kite) { l.z += si * .16 - so * .55; }
  let cb = cos(b.z); let sb = sin(b.z); l = vec3f(l.x * cb - l.y * sb, l.x * sb + l.y * cb, l.z);
  let ch = cos(b.x); let shh = sin(b.x);
  let w = a.xyz + vec3f(l.x * ch + l.z * shh, l.y, -l.x * shh + l.z * ch) * a.w;
  o.cp = g.vp * vec4f(w, 1.); o.wp = w; o.k = b.w; o.sp = s;
  return o;
}
@fragment fn fsBird(i: VF) -> @location(0) vec4f {
  var n = normalize(cross(dpdx(i.wp), dpdy(i.wp))); let V = normalize(g.cam.xyz - i.wp); if (dot(n, V) < 0.) { n = -n; }
  // gulls: white with grey backs and dark wing tips; pelicans: grey-brown
  var alb = mix(mix(vec3f(.62, .62, .60), vec3f(.30, .32, .35), ss(.0, .5, n.y)), vec3f(.03), ss(.82, .95, i.sp));
  if (i.k > .5) { alb = mix(vec3f(.20, .17, .14), vec3f(.085, .075, .07), ss(.5, .9, i.sp)); }
  // black kites: dark brown all over, a paler bar across the inner wing, the tips nearly black
  if (i.k > 1.5) { alb = mix(mix(vec3f(.026, .019, .014), vec3f(.062, .046, .031), ss(.16, .3, i.sp) * ss(.5, .36, i.sp)), vec3f(.010, .008, .007), ss(.6, .95, i.sp)); }
  let L = g.sun.xyz;
  let c = alb * (sunc() * (sat(dot(n, L)) * .8 + sat(-dot(n, L)) * .15) + amb(n, 1.) * 1.2);
  return fin(fog(c, i.wp));
}
`;

// ---------------------------------------------------------------- sunlight in the haze (half res)
// Marches the view ray through the baked shadow map; returns the sunlight the haze scatters to the eye, a = view depth
const W_RAYS = S_G + W_FS + /*wgsl*/`
@group(0) @binding(0) var<uniform> g: G;
@group(0) @binding(1) var sS: sampler_comparison;
@group(0) @binding(2) var tSh: texture_depth_2d;
@group(0) @binding(3) var tDp: texture_depth${AA > 1 ? '_multisampled' : ''}_2d;
@group(0) @binding(4) var sR: sampler;
@group(0) @binding(5) var tD: texture_2d<f32>;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let dp = textureLoad(tDp, vec2i(fc.xy) * 2, 0);
  let uv = fc.xy * 2. * g.res.zw;
  let nd = vec2f(uv.x * 2. - 1., 1. - uv.y * 2.);
  let rv = g.fwd.xyz + g.right.xyz * (nd.x * g.right.w) + g.up.xyz * (nd.y * g.up.w);
  let rl = length(rv); let rd = rv / rl;
  let zl = min(g.fwd.w / max(dp, 1e-6), 2e4);
  var top = 1e5; if (rd.y > 1e-4) { top = max(FTOP - g.cam.y, 0.) / rd.y; }
  let dmax = min(min(zl * rl, top), 4000.); let tm = min(dmax, 150.);
  let ro = g.cam.xyz; let j = ign(fc.xy);
  var acc = 0.; var tau = 0.;
  // steps lengthen with distance: finest near the eye, where the shafts are sharpest
  for (var n = 0; n < ${RAYN}; n++) {
    let u0 = f32(n) / ${RAYN}.; let u1 = f32(n + 1) / ${RAYN}.;
    let t0 = tm * u0 * (.3 + .7 * u0); let t1 = tm * u1 * (.3 + .7 * u1);
    let dt = t1 - t0; let p = ro + rd * (t0 + dt * j);
    let s = g.sm * vec4f(p, 1.);
    let vis = textureSampleCompareLevel(tSh, sS, vec2f(s.x * .5 + .5, .5 - s.y * .5), s.z - .0004);
    // slow drifting wisps
    let wn = textureSampleLevel(tD, sR, p.xz * .011 + vec2f(g.cam.w * .004, p.y * .02), 1.).a;
    let dn = fdens(p.y) * (.5 + wn);
    acc += exp(-(tau + dn * dt * .5)) * dn * vis * dt;
    tau += dn * dt;
  }
  // past the marched stretch the air is taken as sunlit
  acc += exp(-tau) * (1. - exp(-max(ftau(ro + rd * tm, rd, dmax - tm), 0.))) * .5;
  return vec4f(min(sunc() * (phase(dot(rd, g.sun.xyz)) * acc * g.mis.y), vec3f(30.)), zl);
}
`;
// depth-aware 3x3 blur of the half-res shafts (hides the sampling dither)
const W_RBLUR = W_FS + /*wgsl*/`
@group(0) @binding(0) var tR: texture_2d<f32>;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let p = vec2i(fc.xy); let mx = vec2i(textureDimensions(tR)) - 1;
  let c = textureLoad(tR, p, 0);
  var acc = vec3f(0.); var ws = 0.;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let r = textureLoad(tR, clamp(p + vec2i(x, y) , vec2i(0), mx), 0);
    let w = 1. / (.03 + abs(r.a - c.a) / c.a);
    acc += r.rgb * w; ws += w;
  } }
  return vec4f(acc / ws, c.a);
}
`;

// ---------------------------------------------------------------- final composite
const W_POST = S_G + W_FS + /*wgsl*/`
@group(0) @binding(0) var<uniform> g: G;
@group(0) @binding(1) var sC: sampler;
@group(0) @binding(2) var tS: texture_2d<f32>;
@group(0) @binding(3) var tR: texture_2d<f32>;
@group(0) @binding(4) var tB: texture_2d<f32>;
@group(0) @binding(5) var tDp: texture_depth${AA > 1 ? '_multisampled' : ''}_2d;
fn sat3(x: vec3f) -> vec3f { return clamp(x, vec3f(0.), vec3f(1.)); }
fn tmap(x: vec3f) -> vec3f { return sat3((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14)); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy);
  let uv = fc.xy * g.res.zw;
  // depth-aware upsample of the half-res shafts. Where foliage covers only some of a pixel's samples, each sample
  // takes the shafts that belong to its own depth, so thin leaves in front of bright mist don't speckle
  var zs: array<f32, 4>;
  for (var k = 0; k < ${AA > 1 ? 4 : 1}; k++) { zs[k] = min(g.fwd.w / max(textureLoad(tDp, px, k), 1e-6), 2e4); }
  let h = fc.xy * .5 - .5; let b = floor(h); let f = h - b; let bi = vec2i(b);
  let mx = vec2i(textureDimensions(tR)) - 1;
  var acc = vec3f(0.); var ws = 0.;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let r = textureLoad(tR, clamp(bi + o, vec2i(0), mx), 0);
    let bw = mix(1. - f.x, f.x, f32(o.x)) * mix(1. - f.y, f.y, f32(o.y)) + .02;
    var w = 0.;
    for (var j = 0; j < ${AA > 1 ? 4 : 1}; j++) { w += bw / (.02 + abs(r.a - zs[j]) / zs[j]); }
    acc += r.rgb * w; ws += w;
  }
  var c = textureLoad(tS, px, 0).rgb + acc / ws;
  let bl = textureSampleLevel(tB, sC, uv, 0.).rgb;
  c = mix(c, bl, .06) + bl * .025;
  c *= g.mis.x;
  let q = uv - .5;
  c *= 1. - dot(q, q) * .55;
  c = tmap(c);
  // a little more contrast, cool shadows, warm highlights
  let l0 = dot(c, vec3f(.2126, .7152, .0722));
  let l = mix(l0, l0 * l0 * (3. - 2. * l0), .3);
  c *= l / max(l0, 1e-4);
  c = mix(vec3f(l), c, 1.06);
  c += vec3f(-.002, .0, .004) * (1. - l) + vec3f(.012, .004, -.008) * l;
  c = pow(max(c, vec3f(0.)), vec3f(1. / 2.2));
  let n = ign(fc.xy) + ign(fc.xy + 37.) - 1.;
  return vec4f(c + n / 255., 1.);
}
`;
