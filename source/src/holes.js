// ============================================================================
// the course: nine holes, each its own stretch of the island
// ============================================================================
// Distances are metres. x runs along the island, +z is towards the ocean, -z towards the marsh and the river.
// A hole says where its shores lie, where the tee, fairway, green, pin and bunkers are, what water and sand it
// has, and how the wind blows. Everything left out takes the value in HDEF.
//   shore   z0, a, f, p, c: the ocean shoreline z0 + a sin(f x + p) - c x^2; n0, na, nf, np, nc: the river shoreline;
//           xe: half length of the island; ek: how tightly beach and dunes are wrapped round its ends
//   coves   bites the sea takes out of the ocean shore: [x, half width, depth, how tightly its banks are wrapped]
//   dune    k: height of the foredune; win: stretches where it is lower, [x, width, how much]
//   tee     [x, z, height]
//   fair    the mown fairway (or the apron of a par 3) as a chain of [x, z, half width]
//   green   c: centre, r: radius, s: shape, h: height, tilt: slope in x and z, und: [height, wavelengths in x and z,
//           phases] of the swells across it, tier: [bearing, step, offset] of a step between two levels
//   bunk    [x, z, radius, shape]; lag: lagoons [x, z, radius along, radius across, turn]
//   creeks  [x, z, bearing, length, width at start, at end, phase, how much it winds]: from inland down to the river
//   waste   sandy waste as fat lines [x0, z0, x1, z1, half width]; mounds / hollows: [x, z, radius, height]
//   ham     tree islands in the marsh [x, z, radius]; trees: k = how thick the woods are, spec = trees set by hand
//   wind    [x, z (direction it blows to), metres per second]
const HDEF = {
  shore: { z0: 102, a: 7, f: 0.011, p: 0.6, c: 0.00085, n0: -128, na: 12, nf: 0.013, np: 2.1, nc: 0.0011, xe: 212, ek: 1 },
  coves: [], dune: { k: 1, win: [] }, fair: [], bunk: [], lag: [], creeks: [], waste: [], mounds: [], hollows: [], ham: [], trees: { k: 1 },
  wind: [-0.447, -0.894, 2.7],
};
// The round takes a day, and there is no night in it. The sun comes up over the sea beyond the first green, climbs
// across the ocean side of the island through the middle of the round, and sets down the last fairway. For hole n:
// [bearing, height] in radians, and how warm the light is (1 = the gold of a low sun, less as it climbs)
const sunOf = (n) => { const t = n / (HOLES.length - 1), el = mix(0.215, 0.13, t) + 0.38 * sin(PI * t); return [mix(0.62, 2.96, t), el, sstep(0.75, 0.2, el)]; };
const WIDE = { c: 0.0003, nc: 0.0004, xe: 222, ek: 2.2 };   // a long straight stretch of island, for the longer holes
const HOLES = [
  { name: 'Sea Oats', par: 3, seed: 0,
    dune: { k: 1, win: [[80, 40, 0.72]] },
    tee: [-80, -6, 7.5], fair: [[36, 17, 10], [60, 23.5, 10]],
    green: { c: [72, 26], r: 11.5, s: [0.15, 0.6, 0.08, 2], h: 4.3, tilt: [0.016, 0.012], und: [0.09, 0.23, 0.19, 1, 0.4] }, pin: [74.5, 23.5],
    bunk: [[55, 15, 5.5, 0.4], [77, 45.5, 5, 2.1], [91, 20, 4.5, 4.0]],
    lag: [[0, -16, 32, 18, 0.12]],
    creeks: [[-2, -31, -1.72, 118, 2.4, 6, 0.4, 1], [-138, -66, -1.12, 78, 1.2, 4.5, 7, 1], [92, -70, -1.92, 72, 1.2, 4.5, 13, 1], [-56, -76, -2.07, 60, 1, 3.5, 21, 1], [30, -78, -1.27, 56, 1, 3.5, 4, 1]],
    waste: [[-52, 0, 26, 14, 19]], ham: [[62, -88, 13], [-118, -92, 15], [150, -66, 11]],
    trees: { k: 1, spec: [['palm', 93, 37, 1.1], ['palm', 97.5, 31, 0.95], ['palm', 90, 45, 0.9], ['palm', 102, 41, 1.15], ['palm', 96, 12, 1], ['palm', -93, -14, 1.1], ['palm', -90.5, 5.5, 0.9],
      ['palm', -96, -3, 1], ['oak', -36, -34, 1.15], ['palm', 30, -30, 1], ['palm', 34.5, -26, 0.85], ['oak', 44, -34, 1]] } },
  { name: 'Long Beach', par: 4, seed: 1,
    shore: { ...WIDE, z0: 106, n0: -132 }, dune: { k: 1.1, win: [[150, 34, 0.7]] },
    tee: [-172, 8, 5.5], fair: [[-108, 13, 15], [-20, 20, 17], [70, 18, 16], [126, 16, 12]],
    green: { c: [148, 17], r: 12, s: [0.14, 1.4, 0.07, 0.5], h: 4.0, tilt: [0.012, -0.014], und: [0.1, 0.21, 0.24, 0.3, 1.2] }, pin: [151, 20],
    bunk: [[-34, 41, 6, 1.1], [42, -1, 6, 2.6], [132, 31, 5, 0.3], [152, 34, 4.5, 3.1], [165, 9, 4.5, 4.4]],
    creeks: [[-120, -62, -1.3, 80, 1.2, 5, 3, 1], [20, -64, -1.8, 78, 1.2, 5, 9, 1], [130, -58, -1.4, 80, 1.2, 5, 15, 1]],
    waste: [[-150, 14, -124, 12, 13], [10, 44, 110, 40, 9]], ham: [[-60, -100, 13], [80, -98, 12]],
    wind: [0.6, -0.8, 3.4] },
  { name: 'The Inlet', par: 3, seed: 2,
    coves: [[8, 38, 100, 2.4]], dune: { k: 0.9, win: [[8, 70, 0.8]] },
    tee: [-62, 26, 6.5], fair: [[50, 29, 9], [56, 30, 9]],
    green: { c: [68, 31], r: 12.5, s: [0.12, 0.2, 0.07, 1], h: 4.4, tilt: [0.006, 0.008], und: [0.06, 0.25, 0.22, 2, 0.7], tier: [0.15, 0.55, 1.5] }, pin: [74, 35],
    bunk: [[52, 17, 5, 1.7], [84, 40, 4.5, 0.6]],
    creeks: [[-110, -64, -1.4, 80, 1.2, 5, 5, 1], [100, -66, -1.75, 76, 1.2, 5, 11, 1]],
    waste: [[-40, 30, -30, 32, 9]], ham: [[-20, -96, 14], [140, -72, 11]],
    wind: [-0.2, -0.98, 3.1] },
  { name: 'Marsh Bend', par: 4, seed: 3,
    shore: { ...WIDE, z0: 106, n0: -138 }, dune: { k: 1 },
    tee: [-176, 20, 5], fair: [[-116, 18, 15], [-34, 14, 17], [30, -8, 15], [74, -24, 12]],
    green: { c: [134, -40], r: 12, s: [0.16, 2.2, 0.06, 1.5], h: 3.6, tilt: [-0.012, 0.016], und: [0.1, 0.24, 0.2, 0.2, 2] }, pin: [137, -37],
    bunk: [[-24, -8, 6.5, 0.8], [36, 12, 5.5, 3.3], [141, -24, 5, 2], [152, -45, 4.5, 5]],
    creeks: [[96, 6, -1.62, 150, 2.6, 6, 2.2, 0.3], [-90, -70, -1.2, 80, 1.2, 5, 8, 1], [10, -78, -1.9, 70, 1.2, 4.5, 17, 1]],
    waste: [[-152, 22, -132, 20, 12]], ham: [[-30, -104, 14], [176, -84, 10]],
    wind: [-1, 0, 3] },
  { name: 'Hammock', par: 4, seed: 4,
    shore: { ...WIDE, z0: 108, n0: -142 }, dune: { k: 1 },
    tee: [150, -20, 4.6], fair: [[96, -18, 13], [20, -8, 14], [-52, 2, 12], [-90, 4, 10]],
    green: { c: [-112, 5], r: 10.5, s: [0.13, 0.9, 0.09, 3], h: 3.7, tilt: [0.014, 0.01], und: [0.17, 0.3, 0.27, 1.3, 0.2] }, pin: [-115, 3],
    bunk: [[10, 9, 5.5, 2.2], [-97, 19, 4.5, 1], [-101, -10, 5, 3.4], [-128, 12, 4.5, 5.2]],
    creeks: [[-40, -72, -1.5, 76, 1.2, 5, 6, 1], [90, -76, -1.7, 70, 1.2, 5, 12, 1]],
    ham: [[30, -108, 15], [-140, -92, 12]], trees: { k: 3 },
    wind: [1, 0.2, 2] },
  { name: 'Pelican Point', par: 3, seed: 5,
    shore: { z0: 102, a: 5, f: 0.011, p: 0.6, c: 0.0021, n0: -128, na: 8, nf: 0.013, np: 2.1, nc: 0.0025, xe: 214, ek: 1 }, dune: { k: 1, win: [[150, 60, 0.85]] },
    tee: [24, 6, 8], fair: [[156, 2, 8], [164, 2, 8]],
    green: { c: [178, 2], r: 11.5, s: [0.1, 0.4, 0.06, 2.4], h: 3.5, tilt: [0.01, 0.012], und: [0.08, 0.26, 0.2, 0.5, 1.5] }, pin: [182, 0],
    bunk: [[164, 14, 5, 0.9], [171, -13, 4.5, 2.8]],
    creeks: [[-60, -50, -1.4, 60, 1.2, 4.5, 4, 1], [60, -44, -1.75, 56, 1.2, 4.5, 10, 1]],
    waste: [[40, 6, 120, 4, 15]], ham: [[-10, -74, 12]],
    wind: [-0.7, -0.7, 4] },
  { name: 'The Creek', par: 5, seed: 6,
    shore: { ...WIDE, z0: 128, a: 6, n0: -165, ek: 2.5 }, dune: { k: 1 },
    tee: [-195, 38, 5.5], fair: [[-150, 6, 15], [-84, -44, 18], [-40, -22, 16], [46, 34, 18], [100, 14, 16], [146, -16, 13]],
    green: { c: [180, -40], r: 12.5, s: [0.14, 1.1, 0.08, 4], h: 3.8, tilt: [-0.014, 0.012], und: [0.1, 0.22, 0.25, 2.2, 0.9] }, pin: [183, -43],
    bunk: [[-96, -62, 6, 0.4], [58, 52, 6, 2], [165, -27, 5, 1.3], [192, -29, 4.5, 3], [184, -56, 5, 4.6]],
    creeks: [[-16, 14, -1.6, 170, 2.6, 6, 1.4, 0.3], [122, 16, -1.56, 170, 2.6, 6, 3.3, 0.3], [-150, -92, -1.3, 70, 1.2, 4.5, 8, 1]],
    waste: [[-182, 30, -168, 20, 11]], ham: [[60, -128, 14], [-60, -124, 13]],
    wind: [0.5, -0.85, 3] },
  { name: 'Dune Bowl', par: 3, seed: 7,
    dune: { k: 1.7 },
    tee: [-58, 30, 10.5], fair: [[47, 43, 7], [51, 44, 7]],
    green: { c: [62, 46], r: 11, s: [0.12, 1.9, 0.08, 0.7], h: 5.2, tilt: [0.01, -0.008], und: [0.2, 0.31, 0.27, 0.8, 2.4] }, pin: [65, 49],
    bunk: [[46, 33, 4, 1.2]],
    mounds: [[62, 72, 17, 9.5], [86, 50, 15, 9], [72, 23, 14, 8], [38, 64, 12, 8.5]], hollows: [[2, 38, 30, 1.3]],
    creeks: [[-100, -62, -1.4, 80, 1.2, 5, 5, 1], [40, -66, -1.75, 76, 1.2, 5, 11, 1]],
    waste: [[-36, 34, 44, 42, 22]], ham: [[100, -92, 13], [-40, -98, 13]],
    wind: [-0.3, -0.95, 4.4] },
  { name: 'Homeward', par: 4, seed: 8,
    shore: { ...WIDE, z0: 108, n0: -134 }, dune: { k: 1.05, win: [[-150, 40, 0.6]] },
    tee: [178, -6, 6], fair: [[120, 2, 15], [30, 12, 17], [-58, 8, 16], [-86, 0, 13]],
    green: { c: [-152, 8], r: 12.5, s: [0.13, 2.7, 0.07, 1], h: 4.1, tilt: [-0.012, -0.01], und: [0.11, 0.22, 0.26, 1.7, 0.4] }, pin: [-155, 11],
    bunk: [[40, 31, 6, 2.4], [-22, -8, 6, 0.7], [-168, 3, 4.5, 3.8], [-151, -10, 5, 5.4]],
    lag: [[-116, 15, 20, 13, -0.15]],
    creeks: [[-116, 0, -1.5, 120, 2.2, 6, 0.9, 0.5], [60, -70, -1.8, 76, 1.2, 5, 9, 1], [150, -66, -1.3, 70, 1.2, 4.5, 15, 1]],
    waste: [[150, -2, 134, 0, 11]], ham: [[0, -100, 14], [-190, -70, 9]],
    wind: [-0.9, -0.4, 2.5] },
];
