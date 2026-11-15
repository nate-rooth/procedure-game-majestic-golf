// ============================================================================
// terrain: a barrier island with one golf hole on it (load-time), and ground queries (any time)
// ============================================================================
// The island lies along X. The ocean is on the +Z side: beach, then a ridge of dunes. Behind the dunes runs the
// hole, from a tee on an old back dune to a green tucked in behind the foredune. On the -Z side the land falls
// to a salt marsh cut by tidal creeks, and beyond it a river. All water stands at sea level.
const HW = 240, GN = 641, GS = 0.75;   // half width of the world in metres, grid points per side, grid spacing
const CELLS = 20, CELLW = 24;           // culling grid over XZ (one cell = 32 x 32 grid squares)
const SEA = 0;                          // the level of the sea, the lagoon and the creeks
const HGT = new Float32Array(GN * GN);  // ground height
const WDS = new Float32Array(GN * GN);  // distance to the water's edge in metres (0 in the water), at most 30
const FM = 512;                         // field maps over the world: natural sand, marsh, how open to the sea
const SANDF = new Float32Array(FM * FM), MARF = new Float32Array(FM * FM), EXPF = new Float32Array(FM * FM);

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
// steepness: 1 on flat ground, less on slopes
const flat = (x, z) => { const dx = gh(x + 0.8, z) - gh(x - 0.8, z), dz = gh(x, z + 0.8) - gh(x, z - 0.8); return 1.6 / hypot(dx, 1.6, dz); };

// ---------------------------------------------------------------- the hole
const PAR = 3, TEE = [-80, -6], GRN = [72, 26], PIN = [74.5, 23.5];
const HLEN = hypot(GRN[0] - TEE[0], GRN[1] - TEE[1]), HDX = (GRN[0] - TEE[0]) / HLEN, HDZ = (GRN[1] - TEE[1]) / HLEN;
const BUNK = [[55, 15, 5.5, 0.4], [77, 45.5, 5, 2.1], [91, 20, 4.5, 4.0]]; // x, z, radius, shape
const LAG = [0, -16, 32, 18];                                              // the lagoon: x, z, radii
const sdSeg = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1); return hypot(x - ax - dx * t, z - az - dz * t); };
// signed distances in metres (> 0 inside) to the green, to the mown turf (apron and tee box) and to the bunkers
const sdGreen = (x, z) => { const dx = x - GRN[0], dz = z - GRN[1], a = atan2(dz, dx); return 11.5 * (1 + 0.15 * cos(2 * a + 0.6) + 0.08 * cos(3 * a + 2)) - hypot(dx, dz); };
const sdTee = (x, z) => { const lx = (x - TEE[0]) * HDX + (z - TEE[1]) * HDZ, lz = (z - TEE[1]) * HDX - (x - TEE[0]) * HDZ, qx = abs(lx) - 4.2, qz = abs(lz) - 2.6; return 1.2 - hypot(max(qx, 0), max(qz, 0)) - min(max(qx, qz), 0); };
const sdApron = (x, z) => 10 + 2.2 * sin(x * 0.21 + z * 0.13) - sdSeg(x, z, 36, 17, 60, 23.5);
const sdMown = (x, z) => max(sdApron(x, z), sdTee(x, z));
const sdBunk = (x, z) => { let d = -1e9; for (const b of BUNK) { const dx = x - b[0], dz = z - b[1], a = atan2(dz, dx); d = max(d, b[2] * (1 + 0.18 * cos(3 * a + b[3]) + 0.07 * cos(5 * a + b[3] * 2)) - hypot(dx, dz)); } return d; };
const lagQ = (x, z) => { const dx = x - LAG[0], dz = z - LAG[1], lx = dx * 0.993 - dz * 0.12, lz = dz * 0.993 + dx * 0.12; return hypot(lx / LAG[2], lz / LAG[3]); };
// the height the green is built to: tilted towards the front left, with a soft swell across it
const greenH = (x, z) => 4.3 + 0.016 * (x - GRN[0]) + 0.012 * (z - GRN[1]) + 0.09 * sin((x - GRN[0]) * 0.23 + 1) * cos((z - GRN[1]) * 0.19 + 0.4);
// what a ball lies on: 0 rough, 1 fairway or tee, 2 fringe, 3 green, 4 bunker, 5 sand, 6 marsh, 7 water
const LIES = ['Rough', 'Fairway', 'Fringe', 'Green', 'Bunker', 'Sand', 'Marsh', 'Water'];
const surfAt = (x, z) => {
  if (gh(x, z) < SEA - 0.03) return 7;
  if (sdBunk(x, z) > 0) return 4;
  const g = sdGreen(x, z); if (g > 0) return 3; if (g > -1.3) return 2;
  if (sdMown(x, z) > 0) return 1;
  const i = fidx(x, z); return SANDF[i] > 0.5 ? 5 : MARF[i] > 0.5 ? 6 : 0;
};

function genTerrain() {
  rseed(1);
  const sunAz = 0.62;                                  // the sun stands over the sea, ahead and to the right of the tee
  const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
  const zs = (x) => 102 + 7 * sin(x * 0.011 + 0.6) - 0.00085 * x * x;   // the ocean shoreline
  const zn = (x) => -128 + 12 * sin(x * 0.013 + 2.1) + 0.0011 * x * x;  // the river shoreline
  // where (x, z) lies on the island: dO / dR = metres inland from the ocean / river shore, io / im = 0 on the beach /
  // in the marsh rising to 1 on the upland, h = ground height before the hole is built
  const Z = { dO: 0, dR: 0, io: 0, im: 0, h: 0, dune: 0 };
  const zone = (x, z) => {
    const xe = 212 + 16 * (fbm2(z * 0.01 + 5, 1.5, 2, 2) - 0.5) - abs(x);
    const dO = smin(zs(x) - z + 6 * (fbm2(x * 0.02, z * 0.02, 2, 3) - 0.5), xe, 40);
    const dR = smin(z - zn(x) + 14 * (fbm2(x * 0.015 + 9, z * 0.015, 3, 4) - 0.5), xe + 12, 40);
    const io = sstep(38, 78, dO), im = sstep(56, 90, dR + 26 * (fbm2(x * 0.02 + 3, z * 0.02 + 8, 3, 5) - 0.5));
    const up = 2.4 + 2.4 * (fbm2(x * 0.011, z * 0.011, 3, 6) - 0.5) + 0.7 * (fbm2(x * 0.045, z * 0.045, 3, 7) - 0.5);
    const mk = sstep(0, 4, dR), marsh = dR < 0 ? max(-9, 0.07 * dR - 0.0006 * dR * dR) : (0.34 + 0.14 * (fbm2(x * 0.08, z * 0.08, 2, 8) - 0.5)) * mk;
    const beach = dO < 0 ? max(-9, 0.05 * dO - 0.0005 * dO * dO) : 1.75 * (1 - exp(-dO / 30));
    // the foredune: a ridge behind the beach, lower beside the green so the sea shows from there
    const t = dO - 58 - 14 * (fbm2(x * 0.012 + 20, 0.5, 2, 9) - 0.5);
    const hd = (2.4 + 3.6 * fbm2(x * 0.016 + 40, z * 0.004, 3, 10)) * (1 - 0.72 * exp(-pow((x - 80) / 40, 2)));
    const dune = hd * exp(-t * t / (t < 0 ? 121 : 289)) * (0.7 + 0.6 * fbm2(x * 0.06, z * 0.06, 3, 11))
      + 1.5 * fbm2(x * 0.03 + 7, z * 0.03, 2, 12) * exp(-pow((dO - 94) / 14, 2));
    Z.dO = dO; Z.dR = dR; Z.io = io; Z.im = im; Z.dune = dune;
    Z.h = mix(beach, mix(marsh, up, im), io) + dune;
    return Z;
  };
  for (let j = 0, i = 0; j < GN; j++) for (let k = 0; k < GN; k++, i++) HGT[i] = zone(k * GS - HW, j * GS - HW).h;

  // --- sandy waste between tee and green: low hummocks
  const waste = (x, z) => sstep(-3, 2, 19 + 10 * (fbm2(x * 0.06, z * 0.06, 2, 15) - 0.5) - sdSeg(x, z, -52, 0, 26, 14)) * sstep(1.0, 1.3, lagQ(x, z));
  // --- hammocks: low rises in the marsh where trees stand
  const HAM = [[62, -88, 13], [-118, -92, 15], [150, -66, 11]];
  const eachPt = (f) => { for (let j = 0, o = 0; j < GN; j++) for (let k = 0; k < GN; k++, o++) f(k * GS - HW, j * GS - HW, o); };
  eachPt((x, z, o) => {
    const w = waste(x, z); if (w > 0) HGT[o] += w * 0.9 * (fbm2(x * 0.09, z * 0.09, 3, 16) - 0.42);
    for (const c of HAM) { const d = hypot(x - c[0], z - c[1]) + 6 * (fbm2(x * 0.07, z * 0.07, 2, 18) - 0.5); if (d < c[2] + 12) HGT[o] = max(HGT[o], mix(HGT[o], 1.5 + 0.5 * fbm2(x * 0.1, z * 0.1, 2, 19), sstep(c[2] + 9, c[2] - 3, d))); }
  });

  // --- tidal creeks wind through the marsh to the river; the first one drains the lagoon
  const creeks = [];
  const creek = (x, z, a0, len, w0, w1, ph) => {
    const P = [], n = Math.ceil(len / 3);
    for (let i = 0; i <= n; i++) { P.push([x, z, mix(w0, w1, i / n)]); const a = a0 + 0.95 * sin(i * 0.23 + ph) + 0.45 * sin(i * 0.091 + ph * 2); x += cos(a) * 3; z += sin(a) * 3; }
    creeks.push(P);
  };
  creek(-2, -31, -PI / 2 - 0.15, 118, 2.4, 6, 0.4);
  creek(-138, -66, -PI / 2 + 0.45, 78, 1.2, 4.5, 7);
  creek(92, -70, -PI / 2 - 0.35, 72, 1.2, 4.5, 13);
  creek(-56, -76, -PI / 2 - 0.5, 60, 1.0, 3.5, 21);
  creek(30, -78, -PI / 2 + 0.3, 56, 1.0, 3.5, 4);
  for (const P of creeks) for (let i = 0; i < P.length - 1; i++) {
    const ax = P[i][0], az = P[i][1], bx = P[i + 1][0], bz = P[i + 1][1], BAND = 12;
    const k0 = max(0, floor((min(ax, bx) - BAND + HW) / GS)), k1 = min(GN - 1, floor((max(ax, bx) + BAND + HW) / GS) + 1);
    const j0 = max(0, floor((min(az, bz) - BAND + HW) / GS)), j1 = min(GN - 1, floor((max(az, bz) + BAND + HW) / GS) + 1);
    for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) {
      const x = k * GS - HW, z = j * GS - HW, o = k + GN * j, dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      const d = hypot(x - ax - dx * t, z - az - dz * t), w = mix(P[i][2], P[i + 1][2], t);
      // a channel with soft mud banks; where it leaves the lagoon it cuts a gully through higher ground
      HGT[o] = min(HGT[o], mix(HGT[o], -0.95, sstep(w + 2.2 + max(HGT[o], 0) * 2.2, w * 0.45, d)));
    }
  }

  // --- the lagoon, the tee, the green and its bunkers
  eachPt((x, z, o) => {
    let h = HGT[o];
    const q = lagQ(x, z) + 0.3 * (fbm2(x * 0.05, z * 0.05, 2, 17) - 0.5);
    if (q < 1.6) h = mix(h, min(h, q < 1 ? -1.7 * pow(1 - q * q, 0.7) - 0.06 : (q - 1) * 1.3 - 0.06), sstep(1.6, 0.95, q));
    // the tee: the flattened top of an old dune
    const dt = hypot(x - TEE[0], z - TEE[1]);
    if (dt < 40) { const dn = dt + 9 * (fbm2(x * 0.05 + 3, z * 0.05, 3, 13) - 0.5) * sstep(6, 14, dt); h = mix(h, 7.5, sstep(31, 7, dn) * (1 - 0.35 * sstep(7, 31, dn))); if (sdTee(x, z) > -1.5) h = mix(h, 7.5, sstep(-1.5, 0, sdTee(x, z))); }
    // the apron climbs gently to the green; the green is a plateau with shoulders
    const ap = sdApron(x, z); if (ap > -6) h = mix(h, 2.75 + 1.4 * sstep(38, 60, x), 0.75 * sstep(-6, 3, ap));
    const g = sdGreen(x, z); if (g > -11) h = mix(h, greenH(x, z), sstep(-11, 0.8, g));
    const b = sdBunk(x, z); if (b > -4) h += 0.2 * exp(-pow((b + 1.1) / 0.9, 2)) - 0.85 * sstep(-0.4, 2.8, b);
    HGT[o] = h;
  });

  // --- distance to the water's edge (two chamfer passes over the grid)
  for (let o = 0; o < GN * GN; o++) WDS[o] = HGT[o] < SEA + 0.02 ? 0 : 1e9;
  const D1 = GS, D2 = GS * 1.4142;
  for (let j = 0; j < GN; j++) for (let k = 0; k < GN; k++) { const o = k + GN * j; let d = WDS[o];
    if (k > 0) d = min(d, WDS[o - 1] + D1); if (j > 0) { d = min(d, WDS[o - GN] + D1); if (k > 0) d = min(d, WDS[o - GN - 1] + D2); if (k < GN - 1) d = min(d, WDS[o - GN + 1] + D2); } WDS[o] = d; }
  for (let j = GN - 1; j >= 0; j--) for (let k = GN - 1; k >= 0; k--) { const o = k + GN * j; let d = WDS[o];
    if (k < GN - 1) d = min(d, WDS[o + 1] + D1); if (j < GN - 1) { d = min(d, WDS[o + GN] + D1); if (k < GN - 1) d = min(d, WDS[o + GN + 1] + D2); if (k > 0) d = min(d, WDS[o + GN - 1] + D2); } WDS[o] = min(d, 30); }

  // --- field maps: natural sand (beach, dunes, the waste), marsh, and how open the water is to the sea
  for (let j = 0, o = 0; j < FM; j++) for (let k = 0; k < FM; k++, o++) {
    const x = (k + 0.5) / FM * 2 * HW - HW, z = (j + 0.5) / FM * 2 * HW - HW, zo = zone(x, z), h = gh(x, z);
    const ham = HAM.some((c) => hypot(x - c[0], z - c[1]) < c[2] + 4);
    const mar = sstep(1.15, 0.7, h) * zo.io * (1 - sstep(0.5, 0.9, waste(x, z))) * (ham ? 0 : 1);
    const s = max(1 - sstep(64, 90, zo.dO + 20 * (fbm2(x * 0.05, z * 0.05, 2, 14) - 0.5) - zo.dune * 3), waste(x, z), 0.9 * sstep(0.66, 0.74, fbm2(x * 0.035, z * 0.035, 3, 22)) * zo.im);
    SANDF[o] = s * (1 - mar); MARF[o] = mar; EXPF[o] = sstep(30, 5, zo.dO);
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
  return { vb, ib, lo, hi, quads: Q * Q, cm, zone, zs, zn, waste, creeks, HAM, sunAz, wind: [-0.447, -0.894] };
}
