// ============================================================================
// the courses: nine holes each, every hole its own stretch of land
// ============================================================================
// Distances are metres. x runs along the island, +z is towards the ocean, -z towards the marsh and the river.
// A hole says where its shores lie, where the tee, fairway, green, pin and bunkers are, what water and sand it
// has, and how the wind blows. Everything left out takes the value in HDEF.
//   shore   z0, a, f, p, c: the ocean shoreline z0 + a sin(f x + p) - c x^2; n0, na, nf, np, nc: the river shoreline;
//           xe: half length of the island; ek: how tightly beach and dunes are wrapped round its ends;
//           cliff: the land meets the sea in a cliff this high, and no beach; up0: the height of the upland
//   rumple  how much the fairway heaves (0 = smoothed flat); bunkD: how deep the bunkers are dug
//   walls   dry stone walls as lines [x0, z0, x1, z1]; light: where the lighthouse stands [x, z]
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
  shore: { z0: 102, a: 7, f: 0.011, p: 0.6, c: 0.00085, n0: -128, na: 12, nf: 0.013, np: 2.1, nc: 0.0011, xe: 212, ek: 1, cliff: 0, up0: 2.4 },
  coves: [], dune: { k: 1, win: [] }, fair: [], bunk: [], lag: [], creeks: [], waste: [], mounds: [], hollows: [], ham: [], trees: { k: 1 },
  rumple: 0, bunkD: 0.85, walls: [],
  // inland courses (land: 1). mt is the lie of the land: its height at the middle of the map, its fall to the east and
  // the north (per metre), the size and grain of its ridges and hollows, how far the land gives way to the line of
  // play and over what distances from it, how fast the ground climbs to either side of the hole, the lowest dry ground,
  // the height of the rim of ridges round the map and where it starts, the bearings a view is left open on (and how
  // far the land falls away there), and any rounded summits [x, z, radius, height].
  // streams: [half width, x, z, x, z, ...] from head to foot. ledges: cliffs [x, z, bearing of the fall, height,
  // half length, reach]. basins: lakes [x, z, radius, slope of the land round it]
  land: 0, mt: { h0: 20, gx: 0, gz: 0, amp: 8, f: 0.0045, cor: 0.9, cw: [14, 60], wall: 0, floor: 1.2, rim: 36, rim0: 125, open: [], drop: 0, dome: [] },
  streams: [], ledges: [], basins: [],
  wind: [-0.447, -0.894, 2.7],
};
// The round takes a day, and there is no night in it. The sun comes up over the sea beyond the first green, climbs
// across the ocean side of the land through the middle of the round, and sets down the last fairway. For hole n:
// [bearing, height] in radians, and how warm the light is (1 = the gold of a low sun, less as it climbs).
// A course's theme says how high its sun gets (sunArc).
// (and how low it starts and ends: among tall trees it has to stand higher to reach the fairways)
const sunAt = (t) => { const lo = TH.sunLow || [0.215, 0.13], el = mix(lo[0], lo[1], t) + TH.sunArc * sin(PI * t); return [mix(0.62, 2.96, t), el, sstep(0.75, 0.2, el)]; };
const sunOf = (n) => sunAt(n / (HOLES.length - 1));   // (where the sun stands on hole n when the day passes with the round)
// The sky a round is played under, chosen in the menu and kept between visits.
// TOD: the time of day, from 0 (sunrise) to 1 (sunset). Below zero, the day passes with the round as above.
// FOUL: 0 fair weather; 1 foul: low cloud and rain, thick air, more wind, soft wet ground.
let TOD = -1, FOUL = 0;
try { const s = (localStorage.majesticgolfSky || '').split(','); if (s.length === 2) { TOD = +s[0] >= 0 ? clamp(+s[0], 0, 1) : -1; FOUL = s[1] === '1' ? 1 : 0; } } catch {}
const dayOf = (n) => (TOD < 0 ? n / (HOLES.length - 1) : TOD);
const DAYS = ['Sunrise', 'Early morning', 'Morning', 'Midday', 'Afternoon', 'Late afternoon', 'Sunset'], dayName = (t) => DAYS[round(t * (DAYS.length - 1))];
// the wind a hole has in this weather, m/s; and how much sooner the ground stops a ball than on a firm dry day
const windOf = () => HO.wind[2] * (1 + 0.5 * FOUL) + FOUL, softOf = () => (TH.firm || 1) * (1 + 0.3 * FOUL);
const WIDE = { c: 0.0003, nc: 0.0004, xe: 222, ek: 2.2 };   // a long straight stretch of island, for the longer holes
const C_SEA = [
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

// ---------------------------------------------------------------- Dunmara Links: a rough, windy links on a northern shore
// Tall dunes, heaving fairways, small deep bunkers, gorse, a burn, cliffs on three holes, and a lighthouse on the point.
const CLIFF = { cliff: 12, up0: 11 };
const C_LINKS = [
  { name: 'The Strand', par: 4, seed: 21,
    shore: { ...WIDE, z0: 106, n0: -132 }, dune: { k: 2.0, win: [[150, 34, 0.6]] },
    tee: [-178, 6, 6.5], fair: [[-118, 12, 14], [-30, 18, 16], [60, 16, 15], [124, 14, 11]],
    green: { c: [148, 15], r: 11, s: [0.14, 1.4, 0.07, 0.5], h: 4.4, tilt: [0.014, -0.012], und: [0.14, 0.24, 0.27, 0.3, 1.2] }, pin: [150, 17],
    bunk: [[-40, 34, 3.4, 1.1], [-10, 3, 3.2, 2.6], [55, 31, 3.4, 0.3], [95, 2, 3.2, 3.1], [134, 27, 3.4, 4.4], [161, 22, 3.2, 1.9], [140, 3, 3.2, 5.2]],
    creeks: [[-120, -62, -1.3, 80, 1.2, 5, 3, 1], [40, -64, -1.8, 78, 1.2, 5, 9, 1]], ham: [],
    walls: [[-150, -22, -40, -30], [20, -34, 130, -26]], wind: [0.8, -0.6, 5.5] },
  { name: 'The Burn', par: 4, seed: 22,
    shore: { ...WIDE, z0: 106, n0: -138 }, dune: { k: 1.7 },
    tee: [170, -24, 5.5], fair: [[112, -20, 14], [40, -12, 15], [-8, -8, 13], [-52, -4, 12], [-104, 2, 11]],
    green: { c: [-132, 6], r: 10.5, s: [0.16, 2.2, 0.06, 1.5], h: 3.9, tilt: [-0.012, 0.014], und: [0.13, 0.26, 0.22, 0.2, 2] }, pin: [-135, 4],
    bunk: [[60, -29, 3.3, 0.8], [10, 6, 3.3, 3.3], [-70, 12, 3.2, 2], [-118, 18, 3.4, 5], [-147, -3, 3.3, 1.2], [-126, -8, 3.2, 4.1]],
    creeks: [[-30, 22, -1.6, 150, 2.2, 5, 1.1, 0.3], [100, -78, -1.4, 60, 1.2, 4.5, 8, 1]],
    walls: [[150, 0, 60, 8], [-60, -32, -150, -24]], wind: [-0.3, -0.95, 6] },
  { name: 'The Chasm', par: 3, seed: 23,
    shore: { ...CLIFF }, coves: [[10, 34, 95, 1]], dune: { k: 0.5 },
    tee: [-58, 30, 13.5], fair: [[50, 33, 8], [56, 34, 8]],
    green: { c: [66, 34], r: 11, s: [0.12, 0.2, 0.07, 1], h: 12.6, tilt: [0.008, 0.01], und: [0.12, 0.27, 0.24, 2, 0.7] }, pin: [69, 36],
    bunk: [[52, 23, 3.2, 1.7], [80, 45, 3.2, 0.6], [82, 24, 3, 3.9]],
    walls: [[-110, 10, -70, 6], [86, 6, 150, 12]], wind: [-0.5, -0.87, 5] },
  { name: 'The Dell', par: 5, seed: 24,
    shore: { ...WIDE, z0: 128, a: 6, n0: -165, ek: 2.5 }, dune: { k: 2.3 },
    tee: [-195, 30, 7], fair: [[-146, 4, 14], [-84, -40, 16], [-30, -18, 15], [46, 30, 16], [104, 12, 15], [148, -14, 12]],
    green: { c: [180, -36], r: 11.5, s: [0.14, 1.1, 0.08, 4], h: 4.2, tilt: [-0.014, 0.012], und: [0.14, 0.24, 0.27, 2.2, 0.9] }, pin: [183, -39],
    bunk: [[-96, -58, 3.4, 0.4], [-40, -36, 3.2, 2], [58, 48, 3.4, 1.3], [96, -6, 3.2, 3], [166, -24, 3.4, 4.6], [192, -27, 3.2, 0.9], [184, -52, 3.3, 2.2]],
    mounds: [[-112, 8, 22, 11], [8, -32, 20, 10], [72, 54, 22, 12], [150, 22, 18, 10]],
    creeks: [[-16, 12, -1.6, 170, 2.2, 5.5, 1.4, 0.3], [-150, -92, -1.3, 70, 1.2, 4.5, 8, 1]],
    walls: [[-60, 24, 20, 56]], wind: [0.5, -0.85, 5] },
  { name: 'Machair', par: 4, seed: 25,
    shore: { ...WIDE, z0: 106, n0: -134 }, dune: { k: 1.5 },
    tee: [-180, -30, 4.6], fair: [[-120, -28, 15], [-30, -22, 17], [60, -26, 16], [120, -30, 12]],
    green: { c: [150, -32], r: 12, s: [0.13, 0.9, 0.09, 3], h: 3.6, tilt: [0.012, 0.012], und: [0.15, 0.28, 0.25, 1.3, 0.2] }, pin: [153, -30],
    bunk: [[-60, -8, 3.3, 2.2], [-20, -40, 3.3, 1], [30, -8, 3.3, 3.4], [80, -44, 3.3, 5.2], [132, -18, 3.4, 0.5], [165, -24, 3.2, 2.8], [150, -48, 3.3, 4]],
    creeks: [[-80, -64, -1.3, 70, 1.2, 4.5, 3, 1], [90, -66, -1.8, 66, 1.2, 4.5, 9, 1]],
    walls: [[-160, -6, -30, 0], [10, 0, 150, -6]], wind: [-0.9, -0.4, 6.5] },
  { name: 'Wee Stamp', par: 3, seed: 26,
    dune: { k: 2.0, win: [[64, 26, 0.5]] },
    tee: [-50, 34, 10.5], fair: [[52, 39, 6], [56, 40, 6]],
    green: { c: [64, 40], r: 8.6, s: [0.1, 1.9, 0.06, 0.7], h: 6.6, tilt: [0.01, -0.008], und: [0.1, 0.33, 0.3, 0.8, 2.4] }, pin: [66, 42],
    bunk: [[52, 32, 3, 1.2], [55, 50, 3, 0.2], [70, 51.5, 3, 3.3], [76.5, 38, 3, 4.6], [66, 28.5, 3, 2.4]],
    mounds: [[84, 58, 15, 10], [40, 60, 13, 9]],
    creeks: [[-100, -62, -1.4, 80, 1.2, 5, 5, 1], [40, -66, -1.75, 76, 1.2, 5, 11, 1]],
    walls: [[-20, -10, 110, -4]], wind: [-0.2, -0.98, 6.5] },
  { name: 'The Whins', par: 4, seed: 27,
    shore: { ...WIDE, z0: 108, n0: -140 }, dune: { k: 1.8 },
    tee: [-150, -14, 5.2], fair: [[-96, -12, 13], [-20, -2, 14], [40, 16, 12], [66, 24, 10]],
    green: { c: [88, 31], r: 10.5, s: [0.13, 2.7, 0.07, 1], h: 4.6, tilt: [-0.012, -0.01], und: [0.13, 0.25, 0.28, 1.7, 0.4] }, pin: [90, 33],
    bunk: [[-30, 14, 3.3, 2.4], [10, -15, 3.3, 0.7], [58, 35, 3.2, 3.8], [75, 19, 3.3, 5.4], [102, 38, 3.2, 1.5]],
    creeks: [[-60, -74, -1.5, 76, 1.2, 5, 6, 1], [110, -70, -1.7, 70, 1.2, 5, 12, 1]],
    trees: { k: 0.3, scrub: 3 }, walls: [[-120, 10, -40, 22]], wind: [0.9, 0.3, 4.5] },
  { name: 'Lighthouse', par: 3, seed: 28,
    shore: { z0: 102, a: 5, f: 0.011, p: 0.6, c: 0.0021, n0: -128, na: 8, nf: 0.013, np: 2.1, nc: 0.0025, xe: 214, ek: 1, cliff: 10, up0: 9.5 }, dune: { k: 0.5 },
    tee: [20, 4, 12], fair: [[154, 2, 8], [162, 2, 8]],
    green: { c: [174, 2], r: 11, s: [0.1, 0.4, 0.06, 2.4], h: 10.6, tilt: [0.01, 0.012], und: [0.12, 0.28, 0.22, 0.5, 1.5] }, pin: [177, 0],
    bunk: [[160, 13, 3.2, 0.9], [167, -12, 3.2, 2.8], [186, 12, 3, 4.4]],
    light: [197, -4], walls: [[40, -22, 120, -20]], wind: [-0.7, -0.7, 7] },
  { name: 'Home', par: 4, seed: 29,
    shore: { ...WIDE, z0: 106, n0: -134, cliff: 11, up0: 10.5 }, coves: [[-122, 16, 85, 1]], dune: { k: 0.55 },
    tee: [176, 24, 13], fair: [[118, 30, 15], [30, 34, 16], [-60, 30, 15], [-98, 27, 12]],
    green: { c: [-152, 28], r: 12, s: [0.13, 2.7, 0.07, 1], h: 11.6, tilt: [-0.012, -0.01], und: [0.13, 0.24, 0.28, 1.7, 0.4] }, pin: [-155, 30],
    bunk: [[40, 50, 3.4, 2.4], [-20, 14, 3.3, 0.7], [-168, 22, 3.2, 3.8], [-150, 12, 3.3, 5.4], [-140, 42, 3.2, 1.2]],
    light: [-196, 14], walls: [[150, -4, 20, 4], [-30, 0, -150, -4]], wind: [-0.9, -0.4, 5.5] },
];
// Kestrel Falls: a mountain course. Ridges, hollows, a lake far below, streams that come down over ledges of rock.
// Heights are metres above each hole's lowest water. The fairway's turns carry a fourth number: their height.
const C_MTN = [
  { name: 'First Light', par: 4, seed: 40,
    mt: { h0: 30, gx: -0.1, gz: -0.01, open: [[0.3, 0.75]], drop: 30 }, basins: [[480, 110, 295, 0.3]],
    tee: [-175, -45, 46], fair: [[-118, -36, 15, 38], [-40, -18, 17, 27], [40, 6, 16, 20], [92, 26, 13, 17]],
    green: { c: [146, 44], r: 12.5, s: [0.12, 0.6, 0.07, 2], h: 15, tilt: [-0.012, 0.006], und: [0.12, 0.24, 0.26, 0.4, 1.1] }, pin: [149, 47],
    bunk: [[-30, 4, 4, 1], [50, -14, 4.2, 2.2], [128, 34, 3.6, 0.4], [152, 62, 3.8, 3]], wind: [0.6, 0.5, 2] },
  { name: 'Laurel Branch', par: 4, seed: 41,
    mt: { h0: 24, gx: -0.02, gz: 0.08 }, streams: [[1.5, 30, 215, 52, 140, 96, 70, 74, 8, 82, -60, 60, -130, 70, -230]],
    tee: [-178, 30, 28], fair: [[-120, 22, 15, 25], [-45, 4, 16, 21], [30, -14, 15, 19.5]],
    green: { c: [128, -36], r: 12, s: [0.13, 1.9, 0.08, 0.5], h: 20.5, tilt: [0.01, 0.012], und: [0.13, 0.26, 0.23, 1.2, 0.3] }, pin: [125, -33],
    bunk: [[-52, 24, 4, 0.5], [112, -22, 3.6, 2], [140, -52, 3.8, 4]], wind: [0.3, -0.7, 1.8] },
  { name: 'The Falls', par: 3, seed: 42,
    mt: { h0: 26, gx: -0.03, gz: -0.06, amp: 6, cor: 0 }, basins: [[10, 22, 34, 0.22]], ledges: [[-28, -52, 1.1, 20, 85, 50]],
    streams: [[2.5, -110, -215, -70, -140, -22, -75, 4, -42, 14, -14, 12, 5]],
    tee: [60, 100, 17],
    green: { c: [-14, -22], r: 11, s: [0.12, 2.4, 0.08, 1], h: 3.2, tilt: [0.008, 0.014], und: [0.11, 0.27, 0.25, 0.9, 2] }, pin: [-16, -24],
    bunk: [[-30, -8, 3.6, 1], [-8, -41, 3.2, 3]], wind: [-0.4, -0.6, 1.5] },
  { name: 'Switchback', par: 5, seed: 43,
    mt: { h0: 30, gz: 0.14 }, streams: [[1.4, -70, 215, -40, 120, -20, 30, 0, -60, 8, -114, 20, -170, 30, -235]],
    tee: [-150, -140, 11], fair: [[-95, -138, 15, 12], [-40, -132, 16, 14], [40, -98, 16, 20], [86, -40, 15, 27], [84, 30, 15, 34], [50, 80, 13, 39]],
    green: { c: [8, 112], r: 12, s: [0.14, 0.3, 0.07, 3], h: 43, tilt: [0.006, -0.015], und: [0.13, 0.25, 0.27, 2.2, 0.7], tier: [1.9, 0.5, 0] }, pin: [5, 115],
    bunk: [[60, -66, 4, 1], [104, 0, 4, 2.5], [64, 44, 3.8, 0.3], [-8, 100, 3.6, 4], [24, 126, 3.6, 1.6]], wind: [0.5, -0.5, 2.2] },
  { name: 'The Bald', par: 3, seed: 44,
    mt: { h0: 36, amp: 7, cor: 0, rim: 0, rim0: 120, open: [[0, 3.3]], drop: 30, dome: [[-70, 10, 80, 22], [75, -5, 70, 20]] },
    tee: [-72, 14, 61],
    green: { c: [82, -8], r: 12.5, s: [0.13, 1.2, 0.07, 2.5], h: 58.5, tilt: [-0.012, -0.008], und: [0.15, 0.24, 0.26, 0.2, 1.5] }, pin: [85, -6],
    bunk: [[64, -20, 3.6, 1], [86, 10, 3.6, 2.6], [100, -16, 3.4, 4.2]], trees: { k: 1.2, top: 49 }, wind: [0.8, 0.3, 4] },
  { name: 'Hemlock Hollow', par: 4, seed: 45,
    mt: { h0: 22, gx: 0.035, gz: 0.03, amp: 6, wall: 0.3, cw: [12, 45] }, streams: [[1.5, 215, 92, 133, 67, 61, 37, -19, 9, -81, -19, -135, -52, -200, -80, -240, -95]],
    tee: [176, 112, 31], fair: [[122, 92, 13, 28], [50, 62, 13, 24.5], [-30, 34, 13, 21], [-92, 6, 12, 18.5]],
    green: { c: [-146, -22], r: 11.5, s: [0.12, 2, 0.08, 0], h: 17, tilt: [-0.01, -0.006], und: [0.12, 0.26, 0.24, 1.5, 0.2] }, pin: [-148, -20],
    bunk: [[40, 78, 3.6, 1], [-100, 22, 3.6, 2], [-158, -6, 3.4, 0.5], [-130, -34, 3.2, 3]], trees: { k: 2 }, wind: [-0.8, -0.3, 1.2] },
  { name: 'Lake View', par: 4, seed: 46,
    mt: { h0: 28, gx: -0.07, gz: 0.07, open: [[-0.78, 0.8]], drop: 20 }, basins: [[340, -330, 322, 0.2]],
    tee: [-170, 120, 47], fair: [[-116, 98, 15, 40], [-40, 60, 17, 28], [36, 14, 16, 16], [84, -22, 13, 8]],
    green: { c: [126, -56], r: 12.5, s: [0.13, 0.9, 0.08, 3.2], h: 4.2, tilt: [0.01, -0.01], und: [0.12, 0.25, 0.25, 2.6, 1] }, pin: [129, -58],
    bunk: [[-30, 36, 4, 1], [50, 34, 4, 2], [112, -38, 3.6, 0.5], [146, -50, 3.6, 3.3]], wind: [0.7, -0.4, 2.5] },
  { name: 'Cascade', par: 3, seed: 47,
    mt: { h0: 24, gx: 0.02, gz: 0.17, amp: 6, cor: 0 }, ledges: [[-50, 70, -1.571, 9, 45, 30], [-48, 8, -1.571, 7, 40, 25], [26.8, 84.4, -1.864, 8, 40, 60, 1]],
    streams: [[1.6, -50, 220, -42, 130, -56, 60, -44, 5, -8, -17, 26, -30, 44, -80, 40, -160, 50, -235]],
    tee: [30, 95, 40],
    green: { c: [-12, -45], r: 11.5, s: [0.12, 1.5, 0.07, 0.8], h: 12, tilt: [0.004, 0.016], und: [0.12, 0.25, 0.27, 0.6, 2.4] }, pin: [-10, -47],
    bunk: [[-28, -52, 3.4, 1], [4, -58, 3.4, 2.6]], wind: [-0.6, -0.5, 1.6] },
  { name: 'Homeward', par: 4, seed: 48,
    mt: { h0: 20, gx: -0.045, gz: 0.03, open: [[3.0, 0.5]], drop: 25 },
    tee: [182, -60, 12], fair: [[124, -50, 16, 13.5], [40, -28, 18, 17], [-44, -2, 17, 21], [-104, 18, 13, 24.5]],
    green: { c: [-158, 36], r: 13, s: [0.13, 2.8, 0.07, 1.4], h: 28, tilt: [0.012, 0.004], und: [0.14, 0.23, 0.27, 1.9, 0.5] }, pin: [-161, 38],
    bunk: [[60, -10, 4.2, 1], [-30, -22, 4, 2.2], [-140, 22, 3.8, 0.4], [-166, 52, 3.8, 3.5], [-150, 54, 3.4, 5]], wind: [-0.9, 0.2, 2] },
];
// Longleaf: an old sandhills course. Gently rolling sand under tall pines. No rough: beside the fairway there is
// sand and wiregrass. The greens are crowned, and the close-mown banks round them carry a ball away.
const C_PINE = [
  { name: 'Pine Straw', par: 4, seed: 50, mt: { gx: 0.008 },
    tee: [-188, -58, 9.5], fair: [[-128, -48, 18, 9], [-40, -26, 19, 9], [48, -2, 17, 10.5], [98, 14, 14, 11.5]],
    green: { c: [150, 32], r: 12.5, s: [0.11, 0.6, 0.06, 2], h: 12.4, tilt: [-0.006, 0.004], und: [0.08, 0.24, 0.26, 0.4, 1.1], crown: 0.50, sur: 8 }, pin: [152, 30],
    bunk: [[-30, -2, 4.2, 1], [60, -24, 4.4, 2.3], [132, 16, 3.8, 0.5], [160, 52, 3.8, 3.2]], waste: [[-150, -20, -70, 6, 9], [20, -40, 100, -18, 9]], wind: [0.6, 0.5, 2.2] },
  { name: 'Crossroads', par: 4, seed: 51, mt: { gz: 0.006 },
    tee: [-180, 90, 11.5], fair: [[-122, 78, 17, 11], [-40, 52, 18, 10], [36, 6, 16, 9.5], [78, -40, 14, 10]],
    green: { c: [112, -88], r: 12, s: [0.12, 1.9, 0.07, 0.5], h: 11.2, tilt: [0.006, 0.006], und: [0.08, 0.26, 0.23, 1.2, 0.3], crown: 0.55, sur: 9 }, pin: [110, -85],
    bunk: [[-30, 30, 4.4, 0.5], [18, 36, 4.2, 2], [96, -104, 3.8, 4], [130, -78, 3.8, 1.2]], waste: [[-60, 22, 20, -24, 11], [60, 20, 110, -30, 9]], wind: [0.3, -0.7, 2.5] },
  { name: 'Turtleback', par: 3, seed: 52,
    tee: [-78, -38, 11.5],
    green: { c: [76, 14], r: 11, s: [0.1, 2.4, 0.06, 1], h: 12, tilt: [0.004, 0.006], und: [0.06, 0.27, 0.25, 0.9, 2], crown: 0.69, sur: 10 }, pin: [78, 12],
    bunk: [[52, -6, 3.8, 1], [66, 36, 3.6, 3], [100, 4, 3.6, 5]], waste: [[-50, -30, 30, -4, 16]], wind: [-0.4, -0.6, 2] },
  { name: 'Longleaf', par: 5, seed: 53, mt: { gz: 0.012 },
    tee: [-190, -150, 8], fair: [[-135, -132, 17, 8.5], [-52, -96, 18, 9.5], [28, -34, 17, 10.5], [58, 38, 16, 11.5], [22, 102, 14, 12.5]],
    green: { c: [-36, 146], r: 12.5, s: [0.12, 0.3, 0.07, 3], h: 14, tilt: [0.005, -0.008], und: [0.08, 0.25, 0.27, 2.2, 0.7], crown: 0.52, sur: 9 }, pin: [-38, 148],
    bunk: [[-70, -80, 4.4, 1], [0, -66, 4.2, 2.5], [76, 4, 4.2, 0.3], [34, 62, 4, 4], [-20, 128, 3.8, 1.6], [-52, 158, 3.6, 3]], waste: [[-110, -92, -30, -56, 10], [80, -10, 84, 70, 9]], wind: [0.5, -0.5, 2.6] },
  { name: 'The Rise', par: 4, seed: 54, mt: { gz: 0.03, h0: 11 },
    tee: [176, -140, 7.5], fair: [[128, -104, 16, 8.5], [64, -36, 17, 10.5], [14, 36, 16, 13], [-12, 84, 13, 14.5]],
    green: { c: [-40, 132], r: 12, s: [0.12, 1.2, 0.07, 2.5], h: 16.2, tilt: [-0.006, -0.008], und: [0.08, 0.24, 0.26, 0.2, 1.5], crown: 0.55, sur: 9 }, pin: [-42, 130],
    bunk: [[96, -48, 4.2, 1], [36, -20, 4.2, 2.6], [-18, 56, 4, 4.2], [-58, 122, 3.8, 0.6], [-26, 150, 3.6, 2.2]], waste: [[110, -120, 40, -40, 9]], wind: [0.8, 0.3, 3] },
  { name: 'Mill Pond', par: 3, seed: 55, mt: { h0: 9, cor: 0 }, basins: [[-6, 4, 40, 0.11]],
    tee: [-98, 22, 8.5],
    green: { c: [80, -12], r: 12, s: [0.12, 2, 0.07, 0], h: 5.4, tilt: [-0.006, 0.004], und: [0.07, 0.26, 0.24, 1.5, 0.2], crown: 0.47, sur: 8 }, pin: [78, -10],
    bunk: [[58, -30, 3.8, 1], [96, 6, 3.6, 2]], wind: [-0.8, -0.3, 1.6] },
  { name: 'Deception', par: 4, seed: 56, mt: { gx: 0.006 },
    tee: [-170, -20, 10.5], fair: [[-112, -14, 17, 10], [-36, 2, 16, 10], [30, 22, 14, 11], [78, 36, 13, 12]],
    green: { c: [118, 46], r: 10.5, s: [0.1, 0.9, 0.06, 3.2], h: 13.4, tilt: [0.004, -0.004], und: [0.06, 0.25, 0.25, 2.6, 1], crown: 0.76, sur: 10 }, pin: [120, 44],
    bunk: [[-20, -16, 4.2, 1], [10, 34, 4.2, 2], [56, 10, 4, 0.5], [100, 60, 3.8, 3.3], [134, 34, 3.6, 5]], waste: [[-80, 16, 0, 30, 9]], wind: [0.7, -0.4, 2.4] },
  { name: 'The Narrows', par: 4, seed: 57,
    tee: [150, 130, 12.5], fair: [[100, 98, 13, 12], [34, 52, 13, 11], [-36, 6, 13, 10.5], [-86, -28, 12, 10.5]],
    green: { c: [-134, -62], r: 11.5, s: [0.12, 1.5, 0.07, 0.8], h: 11.6, tilt: [0.004, 0.006], und: [0.08, 0.25, 0.27, 0.6, 2.4], crown: 0.55, sur: 8 }, pin: [-136, -60],
    bunk: [[10, 20, 4, 1], [-60, 8, 4, 2.6], [-146, -44, 3.6, 4], [-118, -76, 3.6, 0.8]], trees: { k: 1.6, gap: 24 }, wind: [-0.6, -0.5, 1.8] },
  { name: 'Homecoming', par: 4, seed: 58, mt: { gx: -0.012 },
    tee: [188, -40, 9], fair: [[130, -34, 18, 9.5], [40, -20, 19, 10.5], [-50, -2, 18, 11.5], [-108, 12, 14, 12.5]],
    green: { c: [-162, 28], r: 13, s: [0.12, 2.8, 0.06, 1.4], h: 14, tilt: [0.006, 0.002], und: [0.08, 0.23, 0.27, 1.9, 0.5], crown: 0.50, sur: 9 }, pin: [-164, 30],
    bunk: [[70, -44, 4.4, 1], [-10, 6, 4.2, 2.2], [-140, 14, 3.8, 0.4], [-170, 46, 3.8, 3.5], [-150, 46, 3.4, 5]], waste: [[100, -6, 0, 12, 9]], wind: [-0.9, 0.2, 2.4] },
];
// Willow Bend: the friendly course down the street. Wide fairways, big gentle greens, shallow bunkers, a pond or
// two, shade trees, and houses looking on from behind their lawns.
const PG = (c, r, h, pin, seed) => ({ c, r, s: [0.1, seed, 0.05, seed * 2], h, tilt: [0.004 * cos(seed), 0.004 * sin(seed)], und: [0.05, 0.22, 0.24, seed, seed * 1.7] });
const C_PARK = [
  { name: 'Front Porch', par: 4, seed: 60,
    tee: [-170, -40, 5], fair: [[-112, -32, 22, 5], [-30, -14, 23, 5.5], [40, 4, 21, 6]], green: PG([108, 20], 14.5, 6.5, 0, 0.6), pin: [110, 22],
    bunk: [[-10, 16, 4.6, 1], [84, 0, 4.2, 2.3]], wind: [0.6, 0.5, 1.6] },
  { name: 'Dogwood', par: 4, seed: 61,
    tee: [-165, 70, 6], fair: [[-108, 62, 21, 5.5], [-30, 36, 22, 5], [40, -6, 20, 5]], green: PG([96, -52], 14, 5.6, 0, 1.9), pin: [94, -50],
    bunk: [[10, 30, 4.6, 0.5], [112, -34, 4.2, 2]], wind: [0.3, -0.7, 1.8] },
  { name: 'Duck Pond', par: 3, seed: 62, mt: { cor: 0, h0: 5 }, basins: [[8, -56, 32, 0.055]],
    tee: [-62, -36, 5.5], green: PG([58, 10], 15, 4.4, 0, 2.4), pin: [56, 12],
    bunk: [[72, 28, 4.2, 1]], wind: [-0.4, -0.6, 1.4] },
  { name: 'Cul-de-sac', par: 5, seed: 63,
    tee: [-185, -130, 4.5], fair: [[-128, -118, 22, 4.5], [-46, -90, 23, 5], [30, -40, 22, 5.5], [70, 30, 21, 6], [50, 96, 19, 6.5]], green: PG([-4, 142], 14.5, 7.2, 0, 0.3), pin: [-6, 144],
    bunk: [[-20, -52, 4.6, 1], [92, -4, 4.4, 2.5], [22, 120, 4.2, 4]], wind: [0.5, -0.5, 2] },
  { name: 'Lemonade', par: 4, seed: 64,
    tee: [160, -120, 5], fair: [[112, -90, 21, 5.2], [52, -36, 22, 5.6], [6, 18, 20, 6]], green: PG([-40, 72], 14, 6.6, 0, 1.2), pin: [-42, 70],
    bunk: [[76, -34, 4.4, 1], [-22, 86, 4.2, 2.6]], wind: [0.8, 0.3, 1.8] },
  { name: 'Birdhouse', par: 3, seed: 65, mt: { cor: 0 },
    tee: [-80, 40, 6.5], green: PG([58, -10], 15, 5.5, 0, 2), pin: [60, -12],
    bunk: [[38, -24, 4.2, 1], [74, 8, 4.2, 2]], wind: [-0.8, -0.3, 1.2] },
  { name: 'Sprinkler', par: 4, seed: 66, mt: { h0: 5 }, basins: [[-6, 88, 40, 0.05]],
    tee: [-170, -10, 5], fair: [[-112, -6, 21, 5], [-30, 10, 22, 5], [46, 30, 20, 5.4]], green: PG([116, 52], 14, 6, 0, 0.9), pin: [118, 50],
    bunk: [[-40, -18, 4.6, 1], [96, 36, 4.2, 2]], wind: [0.7, -0.4, 1.8] },
  { name: 'Mulligan', par: 4, seed: 67,
    tee: [150, 110, 6.5], fair: [[98, 84, 21, 6], [28, 44, 22, 5.5], [-40, 6, 20, 5.2]], green: PG([-100, -30], 14, 5.6, 0, 1.5), pin: [-102, -28],
    bunk: [[40, 68, 4.4, 1], [-84, -46, 4.2, 2.6]], wind: [-0.6, -0.5, 1.4] },
  { name: 'Suppertime', par: 4, seed: 68,
    tee: [178, -30, 4.8], fair: [[120, -26, 22, 5], [36, -14, 23, 5.6], [-46, 2, 22, 6.2], [-96, 14, 19, 6.8]], green: PG([-150, 30], 15, 7.6, 0, 2.8), pin: [-152, 32],
    bunk: [[60, 8, 4.6, 1], [-130, 14, 4.2, 0.4], [-160, 50, 4.2, 3.5]], wind: [-0.9, 0.2, 1.6] },
];
// Mor Bagh ("the peacock garden"): an old course on flat ground among tombs. Narrow fairways between walls of
// thorn scrub, the domes of five centuries standing beside the greens, peacocks and spotted deer everywhere.
// ruins: [x, z, what (0 tomb, 1 pavilion, 2 wall), the way it faces, size]
const DG = (c, r, h, seed) => ({ c, r, s: [0.12, seed, 0.07, seed * 2], h, tilt: [0.008 * cos(seed), 0.008 * sin(seed)], und: [0.1, 0.24, 0.26, seed, seed * 1.7] });
const C_BAGH = [
  { name: 'Darwaza', par: 4, seed: 70,
    tee: [-178, -52, 5], fair: [[-120, -44, 13, 5], [-38, -24, 14, 5.2], [40, -4, 13, 5.5], [90, 10, 12, 5.8]], green: DG([140, 28], 11.5, 6.3, 0.6), pin: [142, 30],
    bunk: [[-20, -4, 3.8, 1], [60, -22, 3.8, 2.3], [124, 12, 3.6, 0.5], [150, 46, 3.6, 3.2]], ruins: [[-152, -16, 2, 0.4, 1], [180, 52, 0, -2.1, 1]], wind: [0.6, 0.5, 1.6] },
  { name: 'Kikar', par: 4, seed: 71,
    tee: [-170, 84, 5.5], fair: [[-114, 74, 13, 5.3], [-36, 50, 14, 5], [34, 8, 13, 5], [72, -36, 12, 5.2]], green: DG([104, -82], 11.5, 5.8, 1.9), pin: [102, -80],
    bunk: [[-10, 28, 3.8, 0.5], [50, 30, 3.6, 2], [88, -96, 3.6, 4], [120, -70, 3.6, 1.2]], ruins: [[22, 72, 1, 0.3, 1]], wind: [0.3, -0.7, 1.8] },
  { name: 'Gumbad', par: 3, seed: 72, mt: { cor: 0 },
    tee: [-70, -34, 5.2], green: DG([72, 14], 12, 5.6, 2.4), pin: [74, 12],
    bunk: [[50, -4, 3.6, 1], [64, 34, 3.6, 3]], ruins: [[114, 34, 0, -1.93, 1.15]], wind: [-0.4, -0.6, 1.4] },
  { name: 'Baoli', par: 5, seed: 73, basins: [[112, -10, 24, 0.07]],
    tee: [-186, -146, 4.6], fair: [[-130, -130, 13, 4.6], [-50, -96, 14, 5], [28, -36, 13, 5.2], [58, 36, 13, 5.5], [24, 100, 12, 5.8]], green: DG([-32, 144], 11.5, 6.2, 0.3), pin: [-34, 146],
    bunk: [[-70, -80, 3.8, 1], [0, -66, 3.6, 2.5], [36, 62, 3.6, 4], [-18, 128, 3.6, 1.6], [-48, 156, 3.4, 3]], ruins: [[134, -40, 1, 2.2, 1.1], [-74, 170, 2, 1.2, 1]], wind: [0.5, -0.5, 2] },
  { name: 'Chital', par: 4, seed: 74,
    tee: [172, -136, 4.8], fair: [[124, -102, 13, 5], [62, -36, 14, 5.4], [14, 34, 13, 5.8], [-10, 80, 12, 6]], green: DG([-38, 128], 11.5, 6.4, 1.2), pin: [-40, 126],
    bunk: [[92, -46, 3.8, 1], [34, -18, 3.6, 2.6], [-16, 54, 3.6, 4.2], [-54, 118, 3.6, 0.6]], wind: [0.8, 0.3, 1.8] },
  { name: 'Mor', par: 3, seed: 75, mt: { cor: 0 },
    tee: [-84, 36, 6], green: DG([60, -12], 12, 5.4, 2), pin: [62, -14],
    bunk: [[40, -26, 3.6, 1], [76, 6, 3.6, 2], [52, 10, 3.4, 4]], ruins: [[88, -46, 1, -0.8, 1]], wind: [-0.8, -0.3, 1.2] },
  { name: 'Neem', par: 4, seed: 76,
    tee: [-168, -16, 5], fair: [[-110, -10, 13, 5], [-34, 4, 14, 5.2], [30, 22, 12, 5.5]], green: DG([104, 44], 11, 6, 0.9), pin: [106, 42],
    bunk: [[-20, -14, 3.8, 1], [12, 34, 3.6, 2], [84, 30, 3.6, 0.5], [110, 62, 3.6, 3.3]], wind: [0.7, -0.4, 1.8] },
  { name: 'Shikargah', par: 4, seed: 77,
    tee: [150, 126, 6], fair: [[100, 96, 13, 5.8], [32, 52, 13, 5.5], [-36, 8, 13, 5.2], [-84, -26, 12, 5.2]], green: DG([-130, -60], 11.5, 5.6, 1.5), pin: [-132, -58],
    bunk: [[10, 22, 3.6, 1], [-60, 10, 3.6, 2.6], [-142, -42, 3.4, 4], [-114, -74, 3.4, 0.8]], ruins: [[-62, -72, 2, 0.9, 1]], wind: [-0.6, -0.5, 1.4] },
  { name: 'Maqbara', par: 4, seed: 78,
    tee: [184, -36, 5], fair: [[128, -30, 14, 5.2], [40, -18, 14, 5.6], [-48, -2, 14, 6], [-104, 10, 12, 6.4]], green: DG([-154, 26], 12.5, 7, 2.8), pin: [-156, 28],
    bunk: [[70, -40, 3.8, 1], [-10, 4, 3.6, 2.2], [-136, 10, 3.6, 0.4], [-164, 46, 3.6, 3.5]], ruins: [[-198, 44, 0, 1.77, 1.3]], wind: [-0.9, 0.2, 1.6] },
];

// ---------------------------------------------------------------- the courses, and what sets each apart
// th: what the shaders are told [cloud cover, how grey the light, how dry the turf, 0]; def: what its holes take
// when they don't say; mix: which trees grow where (running shares); scrub: what grows in thickets; spec: the tree set
// out by hand behind greens and tees; sunArc: how high the sun climbs at midday; and what is heard and seen overhead.
const COURSES = [
  { name: 'Sea Oats Island', about: 'A lowcountry ocean course', holes: C_SEA, th: [0, 0, 0, 0], def: {}, sunArc: 0.38,
    models: ['palm', 'oak', 'pine', 'myrtle', 'snag', 'log'], bushes: ['myrtle'], scrub: 'myrtle', spec: 'palm', crickets: 1, pelicans: 1,
    mix: { ham: [['palm', 0.5], ['oak', 0.8], ['myrtle', 1]], dune: [['palm', 0.6], ['myrtle', 1]], up: [['oak', 0.4], ['palm', 0.68], ['pine', 0.86], ['myrtle', 1]] } },
  { name: 'Dunmara Links', about: 'A rough, windy links', holes: C_LINKS, th: [0.6, 0.55, 0.75, 0], sunArc: 0.26,
    def: { rumple: 0.85, bunkD: 1.45, trees: { k: 0.16, scrub: 1.8 }, dune: { k: 1.8, win: [] } },
    models: ['thorn', 'gorse', 'snag', 'log', 'wall', 'light'], bushes: ['gorse'], scrub: 'gorse', spec: null, crickets: 0, pelicans: 0,
    mix: { ham: [['thorn', 0.4], ['gorse', 1]], dune: [['gorse', 1]], up: [['thorn', 0.3], ['gorse', 1]] } },
  { name: 'Kestrel Falls', about: 'A mountain course of ridges and waterfalls', holes: C_MTN, th: [0.3, 0, 0, 1], sunArc: 0.34, sunLow: [0.3, 0.2],
    def: { land: 1, bunkD: 0.75, trees: { k: 1.4 } }, say: ['Raising the ridges', 'Planting the forest'],
    models: ['maple', 'hemlock', 'pine', 'myrtle', 'rock', 'snag', 'log'], bushes: ['myrtle'], scrub: 'myrtle', spec: null, crickets: 0.6, pelicans: 0,
    mix: { ham: [['hemlock', 1]], dune: [['maple', 1]], up: [['maple', 0.86], ['pine', 1]] } },
  { name: 'Longleaf', about: 'An old sandhills course of pines and crowned greens', holes: C_PINE, th: [0.16, 0, 0.42, 1], sunArc: 0.4, sunLow: [0.27, 0.18], ridge: 0.1,
    firm: 0.8, def: { land: 1, sandy: 1, bunkD: 0.7, mt: { h0: 10, amp: 2.6, f: 0.0065, cor: 0.8, cw: [16, 55], rim: 5, rim0: 150, floor: 1.5 }, trees: { k: 0.95, gap: 30 } }, say: ['Shaping the sandhills', 'Planting longleaf pines and wiregrass'],
    models: ['pine', 'blackjack', 'myrtle', 'snag', 'log'], bushes: ['myrtle'], scrub: 'myrtle', spec: null, crickets: 0.8, pelicans: 0,
    mix: { ham: [['pine', 1]], dune: [['pine', 1]], up: [['pine', 0.86], ['blackjack', 1]] } },
  { name: 'Willow Bend', about: 'The friendly course down the street', holes: C_PARK, th: [0.32, 0, -0.75, 1], sunArc: 0.42, sunLow: [0.3, 0.2], ridge: 0.08, firm: 1.2, songbirds: 1,
    def: { land: 1, houses: 1, bunkD: 0.42, mt: { h0: 5.5, amp: 1.5, f: 0.006, cor: 0.85, cw: [20, 60], rim: 4, rim0: 160, floor: 1.6 }, trees: { k: 0.4, gap: 34 } }, say: ['Rolling out the lawns', 'Planting shade trees and willows'],
    models: ['shade', 'willow', 'pine', 'myrtle', 'house'], bushes: ['myrtle'], scrub: 'myrtle', spec: null, crickets: 0.4, pelicans: 0,
    mix: { ham: [['willow', 1]], dune: [['shade', 1]], up: [['shade', 0.88], ['pine', 1]] } },
  { name: 'Mor Bagh', about: 'An old course among tombs, thorn scrub and peacocks', holes: C_BAGH, th: [0.1, 0.1, 0.62, 1], sunArc: 0.42, sunLow: [0.3, 0.2], ridge: 0.05, haze: 2.3, rain: 0, songbirds: 0.5, peacock: 1, kites: 11,
    def: { land: 1, bunkD: 0.6, ruins: [], mt: { h0: 5, amp: 1.1, f: 0.006, cor: 0.85, cw: [14, 45], rim: 3, rim0: 165, floor: 1.6 }, trees: { k: 1.5, gap: 22, scrub: 2.4 } }, say: ['Levelling the old garden', 'Planting thorn trees, and letting the peacocks in'],
    models: ['kikar', 'shade', 'myrtle', 'tomb', 'peacock', 'deer', 'snag'], bushes: ['myrtle'], scrub: 'myrtle', spec: null, crickets: 0.7, pelicans: 0,
    mix: { ham: [['shade', 1]], dune: [['kikar', 1]], up: [['kikar', 0.58], ['shade', 1]] } },
];
// the course being played: CN its number, HOLES its holes, TH what sets it apart
let CN = 0, HOLES = C_SEA, TH = COURSES[0];
function setCourse(c) { CN = c; TH = COURSES[c]; HOLES = TH.holes; }

