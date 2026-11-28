// ============================================================================
// terrain: a barrier island with a golf hole on it (built for each hole), and ground queries (any time)
// ============================================================================
// The island lies along X. The ocean is on the +Z side: beach, then a ridge of dunes. Behind the dunes is the
// upland the hole is played over. On the -Z side the land falls to a salt marsh cut by tidal creeks, and beyond it
// a river. All water stands at sea level. What is particular to a hole comes from its entry in HOLES.
const HW = 240, GN = 641, GS = 0.75;   // half width of the world in metres, grid points per side, grid spacing
const CELLS = 20, CELLW = 24;           // culling grid over XZ (one cell = 32 x 32 grid squares)
const SEA = 0;                          // the level of the sea, the lagoons and the creeks
const HGT = new Float32Array(GN * GN);  // ground height
const WDS = new Float32Array(GN * GN);  // distance to the water's edge in metres (0 in the water), at most 30
const FM = 512;                         // field maps over the world: natural sand, marsh, how open to the sea
const SANDF = new Float32Array(FM * FM), MARF = new Float32Array(FM * FM), EXPF = new Float32Array(FM * FM);
const STRF = new Float32Array(FM * FM); // inland: metres into the water of a stream (> 0 in it), at most 4 either way

// ground height at (x, z): no allocation, safe in the frame loop
const gh = (x, z) => {
  let fx = (x + HW) / GS, fz = (z + HW) / GS;
  fx = fx < 0 ? 0 : fx > GN - 1.001 ? GN - 1.001 : fx; fz = fz < 0 ? 0 : fz > GN - 1.001 ? GN - 1.001 : fz;
  const ix = fx | 0, iz = fz | 0, u = fx - ix, v = fz - iz, i = ix + GN * iz;
  const a = HGT[i], b = HGT[i + 1], c = HGT[i + GN];
  return a + (b - a) * u + (c - a) * v + (a - b - c + HGT[i + GN + 1]) * u * v;
};
const gidx = (x, z) => clamp(round((x + HW) / GS), 0, GN - 1) + GN * clamp(round((z + HW) / GS), 0, GN - 1);
const fidx = (x, z) => clamp(((x + HW) / (2 * HW) * FM) | 0, 0, FM - 1) + FM * clamp(((z + HW) / (2 * HW) * FM) | 0, 0, FM - 1);
// depth of the water standing over the ground at (x, z); <= 0 on dry land
const wdepth = (x, z) => SEA - gh(x, z);
const wdist = (x, z) => WDS[gidx(x, z)];
// metres into the water of a mountain stream (> 0 in it)
const strm = (x, z) => {
  const fx = clamp((x + HW) / (2 * HW) * FM - 0.5, 0, FM - 1.001), fz = clamp((z + HW) / (2 * HW) * FM - 0.5, 0, FM - 1.001), ix = fx | 0, iz = fz | 0, u = fx - ix, v = fz - iz, i = ix + FM * iz;
  return mix(mix(STRF[i], STRF[i + 1], u), mix(STRF[i + FM], STRF[i + FM + 1], u), v);
};
// is the ground at (x, z), g high, under water: below the level of the sea and the lakes, or in a stream
const wetAt = (x, z, g) => g < SEA - 0.03 || (HO.land > 0 && strm(x, z) > 0.2);
// steepness: 1 on flat ground, less on slopes
const flat = (x, z) => { const dx = gh(x + 0.8, z) - gh(x - 0.8, z), dz = gh(x, z + 0.8) - gh(x, z - 0.8); return 1.6 / hypot(dx, 1.6, dz); };

// ---------------------------------------------------------------- the hole being played
// HO is its entry in HOLES with the defaults filled in. TEE, GRN and PIN are [x, z]; (HDX, HDZ) points from tee to
// green and (TDX, TDZ) the way the tee faces; AP is the line of play: tee, the fairway's turns, green.
let HO = null, HN = 0, PAR = 3, TEE = [0, 0], GRN = [0, 0], PIN = [0, 0], HLEN = 1, HDX = 1, HDZ = 0, TDX = 1, TDZ = 0, AP = [], APL = [];
function setHole(n) {
  HN = n; const h = HOLES[n];
  // (what the hole says, over what its course says, over the defaults)
  const d = TH.def;
  HO = { ...HDEF, ...d, ...h, shore: { ...HDEF.shore, ...d.shore, ...h.shore }, dune: { ...HDEF.dune, ...d.dune, ...h.dune }, trees: { ...HDEF.trees, ...d.trees, ...h.trees }, mt: { ...HDEF.mt, ...d.mt, ...h.mt } };
  // (the hole's own seed first: the pins are drawn from it, and must not depend on which hole was looked at last)
  reseed(HO.seed);
  PAR = HO.par; TEE = HO.tee; GRN = HO.green.c; PIN = pinsOf()[(PINR + n) % 3];
  HLEN = hypot(GRN[0] - TEE[0], GRN[1] - TEE[1]); HDX = (GRN[0] - TEE[0]) / HLEN; HDZ = (GRN[1] - TEE[1]) / HLEN;
  AP = [TEE, ...(PAR > 3 ? HO.fair : []), GRN];
  const l = hypot(AP[1][0] - TEE[0], AP[1][1] - TEE[1]); TDX = (AP[1][0] - TEE[0]) / l; TDZ = (AP[1][1] - TEE[1]) / l;
  APL = [0]; for (let i = 1; i < AP.length; i++) APL.push(APL[i - 1] + hypot(AP[i][0] - AP[i - 1][0], AP[i][1] - AP[i - 1][1]));
}
// A green has three pins: the one its hole was laid out with, and two more found by rule. Places on the green are
// tried in an order fixed by the hole's seed, and one is taken if it has 3.5 m of green all round it, lies on a slope
// gentle enough for a ball to stay by the cup, and is 6 m from the pins already found (a second pass asks for less).
// Which pin a green shows changes from round to round: PINR counts the rounds, and hole n shows pin (PINR + n) % 3.
let PINR = 0;
function pinsOf() {
  const g = HO.green, P = [HO.pin];
  for (let pass = 0; pass < 2 && P.length < 3; pass++) for (let k = 0; k < 60 && P.length < 3; k++) {
    const a = ihash(HO.seed, k, 7) * TAU, r = g.r * (0.2 + 0.55 * ihash(HO.seed, k, 9)), x = round((GRN[0] + cos(a) * r) * 10) / 10, z = round((GRN[1] + sin(a) * r) * 10) / 10;
    const sl = hypot(greenH(x + 0.5, z) - greenH(x - 0.5, z), greenH(x, z + 0.5) - greenH(x, z - 0.5));
    if (sdGreen(x, z) < 3.5 || sl > (pass ? 0.055 : 0.032) || P.some((p) => hypot(p[0] - x, p[1] - z) < (pass ? 4 : 6))) continue;
    P.push([x, z]);
  }
  while (P.length < 3) P.push(HO.pin);
  return P;
}
// the point `s` metres along the line of play, into P2 (x, z); and how far along it the point nearest to (x, z) is
const P2 = new Float64Array(2);
function alongAt(s) {
  let i = 1; while (i < AP.length - 1 && APL[i] < s) i++;
  const t = clamp((s - APL[i - 1]) / (APL[i] - APL[i - 1]), 0, 1); P2[0] = mix(AP[i - 1][0], AP[i][0], t); P2[1] = mix(AP[i - 1][1], AP[i][1], t);
}
function alongOf(x, z) {
  let best = 1e9, s = 0;
  for (let i = 1; i < AP.length; i++) { const a = AP[i - 1], b = AP[i], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1), d = hypot(x - a[0] - dx * t, z - a[1] - dz * t); if (d < best) { best = d; s = mix(APL[i - 1], APL[i], t); } }
  return s;
}
const sdSeg = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz + 1e-9), 0, 1); return hypot(x - ax - dx * t, z - az - dz * t); };
// signed distances in metres (> 0 inside) to the green, to the mown turf (fairway and tee box) and to the bunkers
const sdGreen = (x, z) => { const g = HO.green, dx = x - GRN[0], dz = z - GRN[1], a = atan2(dz, dx); return g.r * (1 + g.s[0] * cos(2 * a + g.s[1]) + g.s[2] * cos(3 * a + g.s[3])) - hypot(dx, dz); };
const sdTee = (x, z) => { const lx = (x - TEE[0]) * TDX + (z - TEE[1]) * TDZ, lz = (z - TEE[1]) * TDX - (x - TEE[0]) * TDZ, qx = abs(lx) - 4.2, qz = abs(lz) - 2.6; return 1.2 - hypot(max(qx, 0), max(qz, 0)) - min(max(qx, qz), 0); };
const sdFair = (x, z) => {
  let d = -1e9; const F = HO.fair, wob = sin(x * 0.21 + z * 0.13);
  for (let i = 0; i < F.length - 1; i++) { const a = F[i], b = F[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1), w = mix(a[2], b[2], t); d = max(d, w + 0.22 * w * wob - hypot(x - a[0] - dx * t, z - a[1] - dz * t)); }
  return d;
};
// (green.sur: that many metres of close-mown turf all round the green, for a ball to run away over)
const sdMown = (x, z) => { let d = max(sdFair(x, z), sdTee(x, z)); const s = HO.green.sur; if (s) d = max(d, HO.green.r + s * (1 + 0.25 * sin(atan2(z - GRN[1], x - GRN[0]) * 3 + HO.seed)) - hypot(x - GRN[0], z - GRN[1])); return d; };
const sdBunk = (x, z) => { let d = -1e9; for (const b of HO.bunk) { const dx = x - b[0], dz = z - b[1], a = atan2(dz, dx); d = max(d, b[2] * (1 + 0.18 * cos(3 * a + b[3]) + 0.07 * cos(5 * a + b[3] * 2)) - hypot(dx, dz)); } return d; };
// how far into a lagoon (x, z) is: < 1 inside, 1 at its bank
const lagQ = (x, z) => { let q = 1e9; for (const l of HO.lag) { const dx = x - l[0], dz = z - l[1], c = cos(l[4]), s = sin(l[4]); q = min(q, hypot((dx * c - dz * s) / l[2], (dz * c + dx * s) / l[3])); } return q; };
// the height the green is built to: tilted, with soft swells across it, and on some a step between two levels
const CROWNP = 2.6, BANK = 0.75, BANKW = 7.5;   // the shape of a crowned green's dome; the drop of its bank and how wide that is, metres
const greenH = (x, z) => {
  const g = HO.green, dx = x - GRN[0], dz = z - GRN[1], u = g.und;
  let h = g.h + g.tilt[0] * dx + g.tilt[1] * dz + u[0] * sin(dx * u[1] + u[3]) * cos(dz * u[2] + u[4]);
  if (g.tier) h += g.tier[1] * (sstep(-3.2, 3.2, dx * cos(g.tier[0]) + dz * sin(g.tier[0]) - g.tier[2]) - 0.5);
  // (crown: the green is a turtle's back. Its top is domed, nearly level in the middle and falling away faster towards
  // every edge; and off the edge the ground drops again down a steep bank, `bank` metres in a few paces, so that the
  // whole green stands up out of the land round it)
  if (g.crown) { h += g.crown * (1 - pow(min((dx * dx + dz * dz) / (g.r * g.r), 1), CROWNP / 2)); const sd = sdGreen(x, z); if (sd < 0) h -= (g.bank || BANK) * sstep(0, BANKW, -sd); }
  return h;
};
// what a ball lies on: 0 rough, 1 fairway or tee, 2 fringe, 3 green, 4 bunker, 5 sand, 6 marsh, 7 water
const LIES = ['Rough', 'Fairway', 'Fringe', 'Green', 'Bunker', 'Sand', 'Marsh', 'Water'];
const surfAt = (x, z) => {
  if (wetAt(x, z, gh(x, z))) return 7;
  if (sdBunk(x, z) > 0) return 4;
  const g = sdGreen(x, z); if (g > 0) return 3; if (g > -1.3) return 2;
  // (the close-mown bank round a crowned green plays as fringe: a ball runs over it, and it can be putted from)
  if (HO.green.sur && sdFair(x, z) < 0 && sdTee(x, z) < 0 && sdMown(x, z) > 0) return 2;
  if (sdMown(x, z) > 0) return 1;
  const i = fidx(x, z); return SANDF[i] > 0.5 ? 5 : MARF[i] > 0.5 ? 6 : 0;
};

// With `coarse`, only the lie of the land is worked out, on a coarse grid of its own: that is what the yardage book
// draws its maps from, for holes that have not been built.
function genTerrain(coarse) {
  rseed(1);
  const S = HO.shore, smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
  // the ocean shoreline (with any coves the sea has cut into it) and the river shoreline
  const zs = (x) => { let z = S.z0 + S.a * sin(x * S.f + S.p) - S.c * x * x; for (const c of HO.coves) z -= c[2] * exp(-pow((x - c[0]) / c[1], 4)); return z; };
  const zn = (x) => S.n0 + S.na * sin(x * S.nf + S.np) + S.nc * x * x;
  // where (x, z) lies on the island: dO / dR = metres inland from the ocean / river shore, io / im = 0 on the beach /
  // in the marsh rising to 1 on the upland, up = the height of the upland there, h = ground height before the hole
  const Z = { dO: 0, dR: 0, io: 0, im: 0, h: 0, dune: 0, up: 0 }, cov = HO.coves.length > 0;
  const zoneSea = (x, z) => {
    const xe = (S.xe + 16 * (fbm2(z * 0.01 + 5, 1.5, 2, 2) - 0.5) - abs(x)) * S.ek;
    // metres inland from the ocean shore: straight across, or where a cove bends the shore, to its nearest point
    let ds = zs(x) - z;
    if (cov) { let m = 1e9, xb = x; for (let k = -8; k <= 8; k++) { const xk = x + k * 8, d = hypot(x - xk, z - zs(xk)); if (d < m) { m = d; xb = xk; } }
      for (let k = -7; k <= 7; k++) { const xk = xb + k; m = min(m, hypot(x - xk, z - zs(xk))); } ds = ds < 0 ? -m : m; }
    // round a cove the beach and the dunes are drawn in tight, so the land comes close to the water
    let cm = 1; for (const c of HO.coves) cm += (c[3] - 1) * exp(-(pow(x - c[0], 2) + pow(z - (S.z0 - c[2] * 0.55), 2)) / pow(max(c[1], c[2] * 0.6) * 1.25, 2));
    const dO = smin((ds + 6 * (fbm2(x * 0.02, z * 0.02, 2, 3) - 0.5)) * cm, xe, 40);
    const dR = smin(z - zn(x) + 14 * (fbm2(x * 0.015 + 9, z * 0.015, 3, 4) - 0.5), xe + 12, 40);
    const io = sstep(38, 78, dO), im = sstep(56, 90, dR + 26 * (fbm2(x * 0.02 + 3, z * 0.02 + 8, 3, 5) - 0.5));
    const up = S.up0 + 2.4 * (fbm2(x * 0.011, z * 0.011, 3, 6) - 0.5) + 0.7 * (fbm2(x * 0.045, z * 0.045, 3, 7) - 0.5);
    const mk = sstep(0, 4, dR), marsh = dR < 0 ? max(-9, 0.07 * dR - 0.0006 * dR * dR) : (0.34 + 0.14 * (fbm2(x * 0.08, z * 0.08, 2, 8) - 0.5)) * mk;
    // the foredune: a ridge behind the beach, lower in places so the sea shows from the hole
    const t = dO - 58 - 14 * (fbm2(x * 0.012 + 20, 0.5, 2, 9) - 0.5);
    let hd = (2.4 + 3.6 * fbm2(x * 0.016 + 40, z * 0.004, 3, 10)) * HO.dune.k; for (const w of HO.dune.win) hd *= 1 - w[2] * exp(-pow((x - w[0]) / w[1], 2));
    const dune = hd * exp(-t * t / (t < 0 ? 121 : 289)) * (0.7 + 0.6 * fbm2(x * 0.06, z * 0.06, 3, 11))
      + 1.5 * fbm2(x * 0.03 + 7, z * 0.03, 2, 12) * exp(-pow((dO - 94) / 14, 2));
    Z.dO = dO; Z.dR = dR; Z.io = io; Z.im = im; Z.dune = dune; Z.up = up;
    // (at the island's ends the beach wraps round to the river side and stops there)
    // (or, on a cliff coast, no beach: deep water at the foot of a wall of rock)
    const be = smin(dO, dR + 8, 20), bh = S.cliff ? (be < 0 ? max(-9, -2.5 + 0.1 * be) : -2.5 + (S.cliff + 2.5) * sstep(-1, 13, be) * (0.92 + 0.16 * fbm2(x * 0.05, z * 0.05, 2, 27)))
      : be < 0 ? max(-9, 0.05 * be - 0.0005 * be * be) : 1.75 * (1 - exp(-be / 30));
    Z.h = mix(bh, mix(marsh, up, im), io) + dune * sstep(-5, 30, dR);
    return Z;
  };
  // ---- Inland (a mountainside, or any course away from the sea). The land is a tilted plane with ridges and hollows
  // of noise on it. Along the line of play it gives way to the heights the hole asks for (the tee, each turn of the
  // fairway, the green), as a hole is benched into a slope. Cliffs step it, lakes are let into it (level 0 is the
  // hole's lowest water), and round the edge of the map it climbs to a rim of ridges, except where a view is left
  // open: there it falls away.
  const inland = HO.land > 0, M = HO.mt, gFoot = HO.green.h - (HO.green.crown ? HO.green.bank || BANK : 0), APH = AP.map((p, i) => (i === 0 ? TEE[2] : i === AP.length - 1 ? gFoot : p[3]));   // (the land comes in at the foot of a crowned green's bank)
  for (let i = 1; i < AP.length - 1; i++) if (APH[i] === undefined) { let j = i + 1; while (APH[j] === undefined) j++; APH[i] = mix(APH[i - 1], APH[j], (APL[i] - APL[i - 1]) / (APL[j] - APL[i - 1])); }
  const gaps = HO.streams.map((s) => atan2(s[s.length - 1], s[s.length - 2]));   // the bearings streams leave the map on
  const zoneIn = (x, z) => {
    const n1 = fbm2(x * M.f + 3.1, z * M.f + 7.7, 4, 61) - 0.5, n2 = fbm2(x * M.f * 3.3 + 1.3, z * M.f * 3.3, 3, 62) - 0.5;
    let h = M.h0 + M.gx * x + M.gz * z + M.amp * 2 * n1 + M.amp * 0.9 * n2 + 0.8 * (fbm2(x * 0.05, z * 0.05, 3, 63) - 0.5);
    for (const d of M.dome) h += d[3] * exp(-(pow(x - d[0], 2) + pow(z - d[1], 2)) / (d[2] * d[2]));
    let best = 1e9, hc = APH[0];
    for (let i = 1; i < AP.length; i++) { const a = AP[i - 1], b = AP[i], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1), d = hypot(x - a[0] - dx * t, z - a[1] - dz * t); if (d < best) { best = d; hc = mix(APH[i - 1], APH[i], t); } }
    h = mix(h, hc + M.amp * 0.3 * n2, M.cor * sstep(M.cw[1], M.cw[0], best + 10 * (fbm2(x * 0.02, z * 0.02, 2, 67) - 0.5)));
    h += M.wall * min(max(best - 22, 0), 150);
    h = -smin(-h, -M.floor, 3);
    // the rim: ridges of uneven height that start nearer or further in; gaps where a view is open or a stream leaves
    const r = mix(hypot(x, z), pow(pow(x, 4) + pow(z, 4), 0.25), 0.5) + 60 * (fbm2(x * 0.006 + 20, z * 0.006, 3, 70) - 0.5), an = atan2(z, x), e = pow(sstep(M.rim0, 245, r), 1.6); let op = 0, gap = 0;
    for (const o of M.open) { let da = abs(an - o[0]); da = min(da, TAU - da); op = max(op, sstep(o[1], o[1] * 0.6, da)); }
    for (const a of gaps) { let da = abs(an - a); da = min(da, TAU - da); gap = max(gap, sstep(0.3, 0.1, da)); }
    h += e * (M.rim * (0.4 + 1.2 * fbm2(x * 0.009 + 11, z * 0.009, 3, 65)) * (1 - max(op, gap)) * sstep(24, 95, best) - M.drop * op * sstep(10, 60, best));   // (and it keeps clear of the hole)
    for (const b of HO.basins) { const d = hypot(x - b[0], z - b[1]) - b[2] + 14 * (fbm2(x * 0.012 + 5, z * 0.012, 3, 64) - 0.5); h = smin(h, d > 0 ? 0.25 + d * b[3] * (0.7 + 0.6 * fbm2(x * 0.02, z * 0.02 + 4, 2, 68)) : max(-6, 0.25 + d * 0.2), 2.5); }
    for (const L of HO.ledges) { const c = cos(L[2]), s = sin(L[2]), t = (z - L[1]) * c - (x - L[0]) * s, n = (x - L[0]) * c + (z - L[1]) * s + 2.5 * (fbm2(x * 0.06, z * 0.06, 2, 66) - 0.5) + 16 * (fbm2(x * 0.017 + 7, z * 0.017, 2, 71) - 0.5); h -= L[3] * (0.6 + 0.8 * fbm2(t * 0.025 + L[0], 1.7, 2, 72)) * (sstep(-1.3, 1.3, n) - (L[6] ? 0 : 0.5)) * sstep(L[4], L[4] * 0.55, abs(t)) * exp(-(L[6] ? max(n, 0) : abs(n)) / (L[5] || 45)); }   // (a seventh number: the top stays where it was and only the foot is let down)
    Z.dO = 300; Z.dR = 300; Z.io = 1; Z.im = 1; Z.dune = 0; Z.up = hc; Z.h = h;
    return Z;
  };
  const zone = inland ? zoneIn : zoneSea;
  // --- mountain streams: each a line of points from its head to its foot [x, z, half width of the water, height of its bed]
  const streams = [], crom = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (const s of HO.streams) {
    const C = [], P = []; for (let i = 1; i < s.length; i += 2) C.push([s[i], s[i + 1]]);
    for (let i = 0; i < C.length - 1; i++) { const a = C[max(i - 1, 0)], b = C[i], c = C[i + 1], d = C[min(i + 2, C.length - 1)], n = max(2, round(hypot(c[0] - b[0], c[1] - b[1]) / 2.5));
      for (let k = 0; k < n + (i === C.length - 2 ? 1 : 0); k++) { const t = k / n, x = crom(a[0], b[0], c[0], d[0], t), z = crom(a[1], b[1], c[1], d[1], t); P.push([x, z, s[0] * (0.75 + 0.5 * fbm2(x * 0.11, z * 0.11, 2, 69)), 0]); } }
    streams.push(P);
  }
  const strmA = (x, z) => { let d = -4; for (const P of streams) for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; if (abs(x - a[0]) > 9 || abs(z - a[1]) > 9) continue; d = max(d, a[2] - sdSeg(x, z, a[0], a[1], b[0], b[1])); } return d; };
  // --- sandy waste: low hummocks. Mounds are extra dunes, hollows are scooped out of the sand
  const waste = (x, z) => { let w = 0; for (const a of HO.waste) w = max(w, sstep(-3, 2, a[4] + 10 * (fbm2(x * 0.06, z * 0.06, 2, 15) - 0.5) - sdSeg(x, z, a[0], a[1], a[2], a[3]))); return w * sstep(1.0, 1.3, lagQ(x, z)); };
  const mound = (x, z) => { let w = 0; for (const m of HO.mounds) w = max(w, sstep(m[2] * 1.15, m[2] * 0.3, hypot(x - m[0], z - m[1]))); return w; };
  const gFront = HO.green.crown ? gFoot - 0.1 : greenH(GRN[0], GRN[1]) - 0.25;
  // --- tidal creeks wind down to the river
  const creeks = [];
  for (const c of HO.creeks) {
    const P = [], n = Math.ceil(c[3] / 3); let x = c[0], z = c[1];
    for (let i = 0; i <= n; i++) { P.push([x, z, mix(c[4], c[5], i / n)]); const a = c[2] + (0.95 * sin(i * 0.23 + c[6]) + 0.45 * sin(i * 0.091 + c[6] * 2)) * c[7]; x += cos(a) * 3; z += sin(a) * 3; }
    creeks.push(P);
  }
  // Fills the height grid HG (N x N points, gs metres apart) with the hole's ground. The game's own grid is fine;
  // the yardage book fills a coarse one for each hole
  const fill = (HG, N, gs) => {
  const eachPt = (f) => { for (let j = 0, o = 0; j < N; j++) for (let k = 0; k < N; k++, o++) f(k * gs - HW, j * gs - HW, o); };
  eachPt((x, z, o) => {
    const zo = zone(x, z); let h = zo.h;
    const w = waste(x, z); if (w > 0) h += w * 0.9 * (fbm2(x * 0.09, z * 0.09, 3, 16) - 0.42);
    for (const m of HO.hollows) { const d = hypot(x - m[0], z - m[1]) + 8 * (fbm2(x * 0.05, z * 0.05, 2, 24) - 0.5); if (d < m[2] * 1.3) h = mix(h, min(h, m[3] + 0.5 * fbm2(x * 0.1, z * 0.1, 2, 25)), sstep(m[2] * 1.3, m[2] * 0.4, d)); }
    for (const m of HO.mounds) { const d = hypot(x - m[0], z - m[1]) + 7 * (fbm2(x * 0.06 + 2, z * 0.06, 3, 23) - 0.5); if (d < m[2] * 1.3) h = max(h, mix(h, m[3] * (0.85 + 0.3 * fbm2(x * 0.08, z * 0.08, 2, 26)), sstep(m[2] * 1.3, m[2] * 0.2, d))); }
    for (const c of HO.ham) { const d = hypot(x - c[0], z - c[1]) + 6 * (fbm2(x * 0.07, z * 0.07, 2, 18) - 0.5); if (d < c[2] + 12) h = max(h, mix(h, 1.5 + 0.5 * fbm2(x * 0.1, z * 0.1, 2, 19), sstep(c[2] + 9, c[2] - 3, d))); }
    // the fairway: the ground smoothed to the roll of the upland, climbing gently to the green
    // (on a links it is left to heave: rumple)
    const f = sdFair(x, z); if (f > -8) { const ng = sstep(46, 6, -sdGreen(x, z)); h = mix(h, mix(max(zo.up, 1.5) + HO.rumple * 2 * (fbm2(x * 0.075, z * 0.075, 3, 31) - 0.5), gFront, ng), 0.8 * sstep(-8, 3, f)); }
    HG[o] = h;
  });

  for (const P of creeks) for (let i = 0; i < P.length - 1; i++) {
    const ax = P[i][0], az = P[i][1], bx = P[i + 1][0], bz = P[i + 1][1], BAND = 12;
    const k0 = max(0, floor((min(ax, bx) - BAND + HW) / gs)), k1 = min(N - 1, floor((max(ax, bx) + BAND + HW) / gs) + 1);
    const j0 = max(0, floor((min(az, bz) - BAND + HW) / gs)), j1 = min(N - 1, floor((max(az, bz) + BAND + HW) / gs) + 1);
    for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) {
      const x = k * gs - HW, z = j * gs - HW, o = k + N * j, dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      const d = hypot(x - ax - dx * t, z - az - dz * t), w = mix(P[i][2], P[i + 1][2], t);
      // a channel with soft mud banks; through higher ground it cuts a gully
      HG[o] = min(HG[o], mix(HG[o], -0.95, sstep(w + 2.2 + min(max(HG[o], 0), 4) * 2.2, w * 0.45, d)));
    }
  }

  // --- streams: the bed always runs downhill (through a rise it cuts a ravine), with banks to either side
  if (streams.length) {
    const hg = (x, z) => { const fx = clamp((x + HW) / gs, 0, N - 1.001), fz = clamp((z + HW) / gs, 0, N - 1.001), ix = fx | 0, iz = fz | 0, u = fx - ix, v = fz - iz, i = ix + N * iz; return mix(mix(HG[i], HG[i + 1], u), mix(HG[i + N], HG[i + N + 1], u), v); };
    for (const P of streams) { let bed = 1e9; for (const p of P) { bed = min(bed - 0.02, hg(p[0], p[1]) - 0.55); p[3] = bed; } }
    for (const P of streams) for (let i = 0; i < P.length - 1; i++) {
      const ax = P[i][0], az = P[i][1], bx = P[i + 1][0], bz = P[i + 1][1], BAND = 14;
      const k0 = max(0, floor((min(ax, bx) - BAND + HW) / gs)), k1 = min(N - 1, floor((max(ax, bx) + BAND + HW) / gs) + 1);
      const j0 = max(0, floor((min(az, bz) - BAND + HW) / gs)), j1 = min(N - 1, floor((max(az, bz) + BAND + HW) / gs) + 1);
      for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) {
        const x = k * gs - HW, z = j * gs - HW, o = k + N * j, dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
        const d = hypot(x - ax - dx * t, z - az - dz * t), w = mix(P[i][2], P[i + 1][2], t), b = mix(P[i][3], P[i + 1][3], t);
        if (HG[o] > b) HG[o] = mix(HG[o], b, sstep(w + 1.3 + min(HG[o] - b, 7) * 1.25, w * 0.75, d));
      }
    }
  }

  // --- the lagoons, the tee, the green and its bunkers
  const tH = TEE[2], tR = inland ? min(12 + abs(tH - zone(TEE[0], TEE[1]).h) * 2.4, 17) : 9 + max(tH - 2.4, 0) * 4.4, tF = inland ? 5.5 : 7;
  eachPt((x, z, o) => {
    let h = HG[o];
    if (HO.lag.length) { const q = lagQ(x, z) + 0.3 * (fbm2(x * 0.05, z * 0.05, 2, 17) - 0.5); if (q < 1.6) h = mix(h, min(h, q < 1 ? -1.7 * pow(1 - q * q, 0.7) - 0.06 : (q - 1) * 1.3 - 0.06), sstep(1.6, 0.95, q)); }
    // the tee: the flattened top of a dune
    const dt = hypot(x - TEE[0], z - TEE[1]);
    if (dt < tR + 10) { const dn = dt + 9 * (fbm2(x * 0.05 + 3, z * 0.05, 3, 13) - 0.5) * sstep(6, 14, dt); h = mix(h, tH, sstep(tR, tF, dn) * (1 - 0.35 * sstep(tF, tR, dn))); const s = sdTee(x, z); if (s > -1.5) h = mix(h, tH, sstep(-1.5, 0, s)); }
    // the green is a plateau with shoulders; bunkers are scooped out, with a lip
    const g = sdGreen(x, z), gw = HO.green.crown ? 15 : 11; if (g > -gw) h = mix(h, greenH(x, z), sstep(-gw, 0.8, g));
    const b = sdBunk(x, z); if (b > -4) h += 0.2 * exp(-pow((b + 1.1) / 0.9, 2)) - HO.bunkD * sstep(-0.4, 2.8, b);
    // beyond the island the sea bed falls away, so the edge of the world lies in deep water
    const e = max(abs(x), abs(z)) - 220; if (e > 0 && !inland) h = min(h, mix(h, -7, sstep(0, 16, e)));
    HG[o] = h;
  });
  };
  // natural cover at (x, z) where the ground stands h high, into NAT: sand, marsh, how open to the sea
  const NAT = new Float32Array(3);
  const nat = (x, z, h) => {
    // (a sandy course: most of the ground that is not mown is bare sand)
    if (inland) { NAT[0] = max(waste(x, z), mound(x, z), HO.sandy ? sstep(0.36, 0.46, fbm2(x * 0.022 + 3, z * 0.022, 3, 22)) : 0); NAT[1] = 0; NAT[2] = 0; return zone(x, z); }
    const zo = zone(x, z), wa = max(waste(x, z), mound(x, z)), ham = HO.ham.some((c) => hypot(x - c[0], z - c[1]) < c[2] + 4);
    const mar = sstep(1.15, 0.7, h) * zo.io * (1 - sstep(0.5, 0.9, wa)) * (ham ? 0 : 1);
    const sd = max(S.cliff ? 0 : 1 - sstep(64, 90, zo.dO + 20 * (fbm2(x * 0.05, z * 0.05, 2, 14) - 0.5) - zo.dune * 3), wa, 0.9 * sstep(0.66, 0.74, fbm2(x * 0.035, z * 0.035, 3, 22)) * zo.im);
    // (the river is sheltered near its bank and open water further out)
    NAT[0] = sd * (1 - mar); NAT[1] = mar; NAT[2] = max(sstep(30, 5, zo.dO), sstep(-12, -55, zo.dR));
    return zo;
  };
  // Houses along a neighbourhood hole: a row down each side, well back from the line of play and facing it,
  // wherever the ground (hf gives its height) is dry. Each is [x, z, the way it faces, which house]
  const sites = (hf) => {
    const out = []; if (!HO.houses) return out;
    const tot = APL[APL.length - 1];
    for (const sd of [-1, 1]) for (let s = 12, k = 0; s < tot + 40; s += 25 + 9 * ihash(k, sd + 3, HO.seed), k++) {
      alongAt(min(s, tot)); const px = P2[0], pz = P2[1]; alongAt(min(s, tot) - 3); const l = hypot(px - P2[0], pz - P2[1]) || 1, tx = (px - P2[0]) / l, tz = (pz - P2[1]) / l;
      const off = 62 + 16 * ihash(k, sd + 9, HO.seed), x = px + tx * max(s - tot, 0) - tz * sd * off, z = pz + tz * max(s - tot, 0) + tx * sd * off;
      if (abs(x) > 208 || abs(z) > 208 || hypot(x - GRN[0], z - GRN[1]) < 48 || out.some((o) => hypot(x - o[0], z - o[1]) < 21)) continue;
      let near = 1e9; for (let i = 1; i < AP.length; i++) near = min(near, sdSeg(x, z, AP[i - 1][0], AP[i - 1][1], AP[i][0], AP[i][1])); if (near < 50) continue;
      let dry = true; for (let a = 0; a < 6; a++) if (hf(x + cos(a) * 9, z + sin(a) * 9) < 1.1) dry = false; if (!dry) continue;
      out.push([x, z, atan2(tz * sd, -tx * sd), floor(ihash(k, sd, HO.seed + 2) * 97)]);
    }
    return out;
  };
  if (coarse) { const N = 193, gs = 2.5, MH = new Float32Array(N * N); fill(MH, N, gs); const hc = (x, z) => MH[clamp(round((x + HW) / gs), 0, N - 1) + N * clamp(round((z + HW) / gs), 0, N - 1)]; return { MH, N, gs, zone, nat, NAT, zs, zn, creeks, streams, strmA, houses: sites(hc) }; }
  fill(HGT, GN, GS);

  // where running water can be heard: [x, z, how loud, height], louder the steeper the bed falls
  const falls = [];
  for (const P of streams) for (let i = 2; i < P.length; i += 2) { const p = P[i]; falls.push([p[0], p[1], 0.3 + min((P[i - 2][3] - p[3]) / 5, 1.3), p[3]]); }
  // --- distance to the water's edge (two chamfer passes over the grid)
  // (and, first, how far into a stream each place is)
  STRF.fill(-4);
  if (streams.length) for (let j = 0, o = 0; j < FM; j++) for (let k = 0; k < FM; k++, o++) STRF[o] = strmA((k + 0.5) / FM * 2 * HW - HW, (j + 0.5) / FM * 2 * HW - HW);
  for (let j = 0, o = 0; j < GN; j++) for (let k = 0; k < GN; k++, o++) WDS[o] = HGT[o] < SEA + 0.02 || (streams.length && strm(k * GS - HW, j * GS - HW) > 0.2) ? 0 : 1e9;
  const D1 = GS, D2 = GS * 1.4142;
  for (let j = 0; j < GN; j++) for (let k = 0; k < GN; k++) { const o = k + GN * j; let d = WDS[o];
    if (k > 0) d = min(d, WDS[o - 1] + D1); if (j > 0) { d = min(d, WDS[o - GN] + D1); if (k > 0) d = min(d, WDS[o - GN - 1] + D2); if (k < GN - 1) d = min(d, WDS[o - GN + 1] + D2); } WDS[o] = d; }
  for (let j = GN - 1; j >= 0; j--) for (let k = GN - 1; k >= 0; k--) { const o = k + GN * j; let d = WDS[o];
    if (k < GN - 1) d = min(d, WDS[o + 1] + D1); if (j < GN - 1) { d = min(d, WDS[o + GN] + D1); if (k < GN - 1) d = min(d, WDS[o + GN + 1] + D2); if (k > 0) d = min(d, WDS[o + GN - 1] + D2); } WDS[o] = min(d, 30); }

  // --- field maps: natural sand (beach, dunes, waste, mounds), marsh, and how open the water is to the sea
  for (let j = 0, o = 0; j < FM; j++) for (let k = 0; k < FM; k++, o++) {
    const x = (k + 0.5) / FM * 2 * HW - HW, z = (j + 0.5) / FM * 2 * HW - HW;
    nat(x, z, gh(x, z)); SANDF[o] = NAT[0]; MARF[o] = NAT[1]; EXPF[o] = NAT[2];
  }

  // --- course map (half floats): ground height, and the distances that draw the green, the mown turf and the bunkers
  const CM = 1024, f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
  const half = (v) => { f32[0] = v; const x = u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112; return e <= 0 ? s : e >= 31 ? s | 0x7c00 : s | (e << 10) | ((x & 0x7fffff) >>> 13); };
  const cm = new Uint16Array(CM * CM * 4);
  for (let j = 0, o = 0; j < CM; j++) for (let k = 0; k < CM; k++, o += 4) {
    const x = (k + 0.5) / CM * 2 * HW - HW, z = (j + 0.5) / CM * 2 * HW - HW;
    cm[o] = half(gh(x, z)); cm[o + 1] = half(clamp(sdGreen(x, z), -30, 30)); cm[o + 2] = half(clamp(sdMown(x, z), -30, 30)); cm[o + 3] = half(clamp(sdBunk(x, z), -30, 30));
  }

  // --- mesh: positions + normals, indices grouped by culling cell
  const vb = new ArrayBuffer(GN * GN * 16), vf = new Float32Array(vb), v8 = new Int8Array(vb);
  for (let j = 0, o = 0; j < GN; j++) for (let k = 0; k < GN; k++, o++) {
    const kl = max(k - 1, 0), kr = min(k + 1, GN - 1), jl = max(j - 1, 0), jr = min(j + 1, GN - 1);
    const nx = (HGT[kl + GN * j] - HGT[kr + GN * j]) / ((kr - kl) * GS), nz = (HGT[k + GN * jl] - HGT[k + GN * jr]) / ((jr - jl) * GS), l = hypot(nx, 1, nz);
    vf[o * 4] = k * GS - HW; vf[o * 4 + 1] = HGT[o]; vf[o * 4 + 2] = j * GS - HW;
    v8[o * 16 + 12] = round(nx / l * 127); v8[o * 16 + 13] = round(1 / l * 127); v8[o * 16 + 14] = round(nz / l * 127); v8[o * 16 + 15] = 127;
  }
  const Q = (GN - 1) / CELLS, ib = new Uint32Array((GN - 1) * (GN - 1) * 6), lo = new Float32Array(CELLS * CELLS).fill(1e9), hi = new Float32Array(CELLS * CELLS).fill(-1e9);
  let n = 0;
  for (let cz = 0; cz < CELLS; cz++) for (let cx = 0; cx < CELLS; cx++) {
    const c = cx + CELLS * cz;
    for (let j = cz * Q; j < (cz + 1) * Q; j++) for (let k = cx * Q; k < (cx + 1) * Q; k++) {
      const a = k + GN * j, b = a + 1, d = a + GN, e = d + 1;
      for (const v of [a, b, d, e]) { const y = HGT[v]; if (y < lo[c]) lo[c] = y; if (y > hi[c]) hi[c] = y; }
      // split along the flatter diagonal
      if (abs(HGT[a] - HGT[e]) < abs(HGT[b] - HGT[d])) { ib[n++] = a; ib[n++] = d; ib[n++] = e; ib[n++] = a; ib[n++] = e; ib[n++] = b; }
      else { ib[n++] = a; ib[n++] = d; ib[n++] = b; ib[n++] = b; ib[n++] = d; ib[n++] = e; }
    }
  }
  return { vb, ib, lo, hi, quads: Q * Q, cm, zone, zs, zn, waste, creeks, streams, strmA, falls, houses: sites(gh) };
}
