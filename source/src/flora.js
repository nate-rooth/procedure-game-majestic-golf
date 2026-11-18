// ============================================================================
// flora: procedural trees, grasses and driftwood, and where they grow (load-time only)
// ============================================================================
// A plant is first described as tubes (trunk, limbs, stalks) and foliage cards, then baked into up to three levels of
// detail. Solid materials: 1 palmetto trunk, 2 pine bark, 3 oak bark, 6 dead wood, 8 flagstick, 9 tee marker.
// Card kinds: 1 oak leaves, 3 turf grass, 4 flower, 5 pine tuft, 6 myrtle leaves, 7 palmetto fan, 9 sea oats,
// 10 dune grass, 11 cordgrass, 12 flag.
const MODELS = [];
const SIDES = [[10, 6, 4], [6, 4, 0], [4, 0, 0]]; // tube sides by detail level and branch level (0 = left out)
const WIDEN = [1, 1.4, 2.2];                     // fewer cards are made wider

function bake(d, mat, kind, name, ld) {
  const solid = [], cards = [];
  for (let lod = 0; lod < 3; lod++) {
    const m = new Mesh();
    for (const t of d.tubes || []) {
      const sides = t.sides ? t.sides[lod] : SIDES[lod][t.lvl]; if (!sides) continue;
      // the coarsest level keeps three rings of the trunk
      const n = t.pts.length, idx = lod === 2 && n > 3 ? [0, n >> 1, n - 1] : lod === 1 && n > 6 ? t.pts.map((_, k) => k).filter((k) => k % 2 === 0 || k === n - 1) : t.pts.map((_, k) => k);
      m.tube(idx.map((k) => t.pts[k]), (k, an) => t.radf(idx[k], an), sides, t.cap !== false, t.aux ? (k) => t.aux(idx[k]) : null);
    }
    if (d.mesh) m.add(d.mesh[min(lod, d.mesh.length - 1)]);
    solid.push(m.build());
    const c = new Cards();
    for (const k of d.cards || []) {
      if ((k.imp || 0) > 2 - lod) continue;
      const o = lod ? { ...k.o, rows: max(1, (k.o.rows || 1) >> lod), cols: lod > 1 ? 2 : k.o.cols, curl: lod > 1 ? 0 : k.o.curl } : k.o;
      c.card(k.b, k.d, k.s, k.len * (lod ? 1.06 : 1), k.wid * (k.fix ? 1 : WIDEN[lod]), o);
    }
    cards.push(c.build());
  }
  MODELS.push({ name, mat, kind, solid, cards, r: d.r || 0, h: d.h || 1, cr: d.cr || 1, cb: d.cb || 0, perch: d.perch || [], ld, trunk: d.trunk });
  return MODELS.length - 1;
}

// ---------------------------------------------------------------- cabbage palmetto: a stout trunk, a round head of fans
function genPalmetto(H) {
  const r0 = rr(0.16, 0.21), tubes = [], cards = [], la = rnd() * TAU, lean = rr(0.02, 0.13) * H, tp = [];
  const axis = (y) => { const t = y / H; return [cos(la) * lean * t * t, y, sin(la) * lean * t * t]; };
  for (let k = 0; k <= 10; k++) tp.push(axis(k === 0 ? -1 : H * k / 10));
  // the trunk swells at the foot and again under the crown, where the old leaf bases still cling
  const rad = (y) => r0 * (1 + 0.3 * exp(-max(y, 0) / 0.5) + 0.25 * sstep(H * 0.72, H, y));
  tubes.push({ pts: tp, lvl: 0, radf: (k, an) => rad(tp[k][1]) * (1 + 0.05 * cos(7 * an + k * 1.7)), aux: (k) => mix(0.55, 1, sstep(0, 1.2, tp[k][1])) * mix(1, 0.55, sstep(H - 1.4, H, tp[k][1])) });
  const top = axis(H), nf = ri(22, 30);
  for (let i = 0; i < nf; i++) {
    // from the youngest fans, upright in the middle, to the oldest, hanging dry against the trunk
    const t = i / nf, az = i * 2.399 + rr(-0.25, 0.25), el = mix(1.3, -0.85, pow(t, 0.85)) + rr(-0.12, 0.12);
    const d = [cos(az) * cos(el), sin(el), sin(az) * cos(el)], s = [-sin(az), 0, cos(az)];
    const pl = rr(0.55, 0.95) * mix(0.6, 1.15, t), fl = rr(1.25, 1.7) * mix(0.8, 1, sstep(0, 0.25, t));
    const base = vadd(top, d, 0.1), pe = vadd(base, d, pl); pe[1] -= 0.1 * pl * max(0, 1 - el);
    tubes.push({ pts: [base, pe], lvl: 2, radf: (k) => 0.024 - k * 0.008, aux: () => 0.7 });
    cards.push({ b: vadd(pe, d, -0.06), d, s, len: fl, wid: fl * 1.2, imp: i % 3,
      o: { rows: 3, cols: 3, droop: mix(0.2, 0.8, t), curl: fl * mix(0.2, 0.12, t), nb: vnorm([d[0] * 0.5, 0.85, d[2] * 0.5]), nk: 0.4, ao0: 0.4, ao1: 1, sw0: 0.25, sw1: 1, rnd: t > 0.87 ? rr(0.91, 1) : rr(0, 0.89) } });
  }
  return { tubes, cards, perch: [], r: r0 * 1.2, h: H + 1.7, cr: 2.5, cb: H - 1.3 };
}

// ---------------------------------------------------------------- pine: tall bare stem, a high crown of needle tufts
// P (for other conifers): cb = where the crown starts (share of the height), n = how many boughs, tap = how much
// shorter they get towards the top, len = their length, droop = they hang instead of reaching up
function genPine(H, P = {}) {
  const r0 = H * rr(0.013, 0.017) + 0.05, cb = H * (P.cb || rr(0.55, 0.7)), tubes = [], cards = [], perch = [];
  const la = rnd() * TAU, lean = rr(0, 0.05) * H, wob = rr(0.2, 0.6), wp = rnd() * TAU;
  const axis = (y) => { const t = y / H; return [cos(la) * lean * t * t + sin(t * 4 + wp) * wob * t, y, sin(la) * lean * t * t + cos(t * 3 + wp) * wob * t]; };
  const rad = (y) => r0 * pow(max(1 - y / H, 0), 0.7) + 0.03, tp = [], fp = rnd() * TAU;
  for (let k = 0; k <= 12; k++) tp.push(axis(k === 0 ? -1.2 : H * 0.96 * pow(k / 12, 1.5)));
  tubes.push({ pts: tp, lvl: 0, radf: (k, an) => { const y = max(tp[k][1], 0); return rad(y) * (1 + 0.4 * exp(-y / (r0 * 2)) * (0.6 + 0.4 * cos(5 * an + fp))); },
    aux: (k) => mix(0.5, 1, sstep(0, 1.5, tp[k][1])) * mix(1, 0.7, sstep(cb, cb + 4, tp[k][1])) });
  for (let y = rr(4, 7); y < cb; y += rr(1.5, 4)) {
    const az = rnd() * TAU, c = axis(y), l = rr(0.4, 1.8), r = rad(y);
    tubes.push({ pts: [[c[0] + cos(az) * r * 0.7, y, c[2] + sin(az) * r * 0.7], [c[0] + cos(az) * (r + l), y + l * rr(-0.2, 0.3), c[2] + sin(az) * (r + l)]], lvl: 2, radf: (k) => 0.05 - k * 0.03, aux: () => 0.7 });
  }
  const cc = [0, mix(cb, H, 0.55), 0];
  let ti = 0;
  const tuft = (p, R) => {
    const nb = vnorm([p[0] - cc[0], (p[1] - cc[1]) * 0.7 + 2.5, p[2] - cc[2]]), a = rnd() * TAU, d = [cos(a), rr(-0.1, 0.25), sin(a)], s = [-sin(a), 0, cos(a)];
    const ao = 0.45 + 0.55 * sstep(0.5, 3.5, hypot(p[0] - cc[0], p[2] - cc[2]) + (p[1] - cc[1]));
    cards.push({ b: vadd(p, d, -R), d, s, len: 2 * R, wid: 2 * R, imp: ti++ % 2, o: { nb, nk: 0.6, ao0: ao, ao1: ao, sw0: 0.6, sw1: 1 } });
    cards.push({ b: [p[0], p[1] - R * 0.75, p[2]], d: [0, 1, 0], s: d, len: 1.6 * R, wid: 2 * R, imp: ti % 3 ? 2 : 1, o: { nb, nk: 0.7, ao0: ao, ao1: ao, sw0: 0.6, sw1: 1 } });
    cards.push({ b: [p[0], p[1] - R * 0.75, p[2]], d: [0, 1, 0], s, len: 1.6 * R, wid: 2 * R, imp: 2, o: { nb, nk: 0.7, ao0: ao, ao1: ao, sw0: 0.6, sw1: 1 } });
  };
  const nl = P.n || ri(7, 11);
  let cr = 0;
  for (let i = 0; i < nl; i++) {
    const t = (i + rnd()) / nl, y = mix(cb, H * 0.95, t), az = i * 2.4 + rr(-0.5, 0.5), len = (P.n ? rr(3.6, 5) : rr(2.4, 5)) * (1 - (P.tap || 0.55) * t) * (P.len || 1) * H / 24, el = P.droop ? rr(-0.3, 0.05) : rr(0.05, 0.6), c = axis(y);
    const d = [cos(az) * cos(el), sin(el), sin(az) * cos(el)], bp = [];
    for (let k = 0; k <= 4; k++) { const u = k / 4; bp.push([c[0] + d[0] * len * u, c[1] + d[1] * len * u + (P.droop ? -0.12 : 0.3) * len * u * u, c[2] + d[2] * len * u]); }
    const br = max(0.05, rad(y) * 0.5);
    tubes.push({ pts: bp, lvl: 1, radf: (k) => br * (1 - k * 0.2), aux: () => 0.65 });
    for (const u of P.droop ? [0.28, 0.48, 0.66, 0.83, 1] : [0.5, 0.75, 1]) { const k = u * 4, p = vlerp(bp[floor(k)], bp[min(4, floor(k) + 1)], k - floor(k)); tuft([p[0] + rr(-0.5, 0.5), p[1] + rr(0, 0.5), p[2] + rr(-0.5, 0.5)], rr(0.6, 1.0) * (P.droop ? 1.5 : 1) * H / 24); }
    if (rnd() < 0.5) perch.push(bp[2]);
    cr = max(cr, len + 0.8);
  }
  for (let i = 0; i < 3; i++) tuft(vadd(axis(H * 0.97), [rr(-0.6, 0.6), rr(-0.2, 0.6), rr(-0.6, 0.6)]), rr(0.7, 1.0) * H / 24);
  return { tubes, cards, perch, r: r0, h: H, cr, cb, trunk: (y) => { const p = axis(y); return [rad(y) * (1 + 0.4 * exp(-y / (r0 * 2)) * 0.6), p[0], p[2]]; } };
}

// ---------------------------------------------------------------- broadleaf: a trunk that forks again and again
// P: r0k trunk radius per metre of height, trunk share of the height, spread of the forks, levels of forking,
// leaf card size and how many per metre of twig, crook (how wavy the limbs are), dead (no leaves, broken top),
// wide (the whole tree stretched sideways: the low spreading crown of a live oak)
function genBroad(H, P) {
  const r0 = H * P.r0k * rr(0.9, 1.15) + 0.03, tubes = [], cards = [], perch = [], fp = rnd() * TAU, fl = ri(4, 7);
  const cc = [0, H * 0.68, 0], crR = H * 0.3;
  let cr = 1, cbm = H;
  const limb = (p, d, len, r, lvl) => {
    const n = lvl === 0 ? 8 : lvl === 1 ? 5 : 3, pts = [p]; let q = p, dd = d;
    for (let k = 1; k <= n; k++) {
      dd = vnorm([dd[0] + rr(-1, 1) * P.crook, dd[1] + rr(-0.5, 1) * P.crook + (lvl ? 0.06 : 0.1), dd[2] + rr(-1, 1) * P.crook]);
      q = vadd(q, dd, len / n); pts.push(q);
    }
    const tap = lvl === 0 ? 0.5 : 0.75;
    tubes.push({ pts, lvl: min(lvl, 2), radf: lvl === 0 ? (k, an) => { const y = max(pts[k][1], 0); return r * (1 - tap * k / n) * (1 + 0.7 * exp(-y / (r0 * 2.2)) * (0.6 + 0.4 * cos(fl * an + fp))); } : (k) => max(r * (1 - tap * k / n), 0.012),
      aux: (k) => lvl === 0 ? mix(0.5, 1, sstep(0, 1.5, pts[k][1])) * mix(1, 0.6, sstep(H * 0.35, H * 0.6, pts[k][1])) : 0.6 });
    const at = (u) => { const k = min(u * n, n - 1e-3); return vlerp(pts[floor(k)], pts[floor(k) + 1], k - floor(k)); };
    if (lvl >= 1 && lvl <= 2 && rnd() < 0.3 && pts[1][1] > 3) perch.push(at(rr(0.4, 0.8)));
    if (lvl < P.levels) {
      const nc = lvl === 0 ? ri(3, 5) : ri(2, 3), a0 = rnd() * TAU;
      for (let c = 0; c < nc; c++) {
        const u = lvl === 0 ? mix(0.5, 1, (c + rnd()) / nc) : rr(0.35, 1), az = a0 + c * TAU / nc + rr(-0.4, 0.4), sp = P.spread * rr(0.7, 1.3) * (lvl === 0 ? 1 : 1.15);
        // turn away from the parent's direction by `sp` towards the azimuth az
        const ax = vnorm(vcross(dd, [cos(az), 0.01, sin(az)])), nd = vnorm(qRot(qAxis(ax[0], ax[1], ax[2], -sp), dd));
        limb(at(u), nd, len * rr(0.52, 0.72) * (lvl === 0 ? 1 : 0.95), r * (lvl === 0 ? 0.42 : 0.55) * (1 - tap * u * 0.6), lvl + 1);
      }
      if (lvl === 0 && !P.dead) limb(q, dd, len * 0.5, r * (1 - tap) * 0.9, lvl + 1); // the leader carries on
    }
    if (lvl >= 2 && !P.dead) {
      const nlf = max(2, round(len * P.dens));
      for (let i = 0; i < nlf; i++) {
        const c = vadd(at(rr(0.25, 1)), [rr(-1, 1) * P.fill, rr(-0.6, 0.8) * P.fill, rr(-1, 1) * P.fill]), sz = P.leaf * rr(0.8, 1.3), a = rnd() * TAU, tl = rr(-0.5, 0.5) - (P.hang || 0);
        const dl = [cos(a) * cos(tl), sin(tl), sin(a) * cos(tl)], sl = vnorm([-sin(a), rr(-0.3, 0.3), cos(a)]);
        const ro = hypot(c[0] - cc[0], c[1] - cc[1], c[2] - cc[2]), nb = vnorm([c[0] - cc[0], c[1] - cc[1] + crR * 0.5, c[2] - cc[2]]);
        cards.push({ b: vadd(c, dl, -sz / 2), d: dl, s: sl, len: sz, wid: sz, imp: (cards.length % 6 === 0) ? 0 : (cards.length % 2) ? 1 : 2,
          o: { nb, nk: 0.65, ao0: 0.3 + 0.7 * sstep(0.2, 1.1, ro / crR), ao1: 0.3 + 0.7 * sstep(0.2, 1.1, ro / crR), sw0: 0.7, sw1: 1 } });
        cr = max(cr, hypot(c[0], c[2]) + sz * 0.4); cbm = min(cbm, c[1] - sz * 0.3);
      }
    }
  };
  limb([0, -1.2, 0], vnorm([rr(-0.04, 0.04), 1, rr(-0.04, 0.04)]), H * rr(P.trunk[0], P.trunk[1]) + 1.2, r0, 0);
  // radius and centre of the trunk at height y (0 above its top)
  const tp = tubes[0].pts, trunk = (y) => {
    let k = 0; while (k < tp.length - 2 && tp[k + 1][1] < y) k++;
    const f = (y - tp[k][1]) / (tp[k + 1][1] - tp[k][1]); if (f > 1) return [0, tp[k + 1][0], tp[k + 1][2]];
    return [r0 * (1 - 0.5 * (k + f) / (tp.length - 1)) * (1 + 0.7 * exp(-max(y, 0) / (r0 * 2.2)) * 0.6), mix(tp[k][0], tp[k + 1][0], f), mix(tp[k][2], tp[k + 1][2], f)];
  };
  // (bend: the whole tree leans one way, more the higher it goes)
  if (P.bend) { for (const t of tubes) for (const p of t.pts) p[0] += P.bend * 0.16 * pow(max(p[1], 0), 1.35); for (const c of cards) c.b[0] += P.bend * 0.16 * pow(max(c.b[1], 0), 1.35); }
  const wd = P.wide || 1;
  if (wd !== 1) { for (const t of tubes) for (const p of t.pts) { p[0] *= wd; p[2] *= wd; } for (const c of cards) { c.b[0] *= wd; c.b[2] *= wd; } }
  return { tubes, cards, perch, r: r0, h: H, cr: (P.dead ? 1.5 : cr) * wd, cb: P.dead ? H : max(cbm, 2), trunk };
}
const MAPLE = { r0k: 0.021, trunk: [0.36, 0.5], spread: 0.78, levels: 3, leaf: 2.1, dens: 3.0, fill: 0.95, crook: 0.14 };   // a tall forest hardwood
const KIKAR = { r0k: 0.03, trunk: [0.3, 0.42], spread: 1.1, levels: 3, leaf: 1.25, dens: 3.6, fill: 0.5, crook: 0.32, wide: 1.5 };   // a flat-topped thorn tree of dry country
const SHADE = { r0k: 0.026, trunk: [0.28, 0.38], spread: 0.9, levels: 3, leaf: 2.2, dens: 3.1, fill: 1.0, crook: 0.16, wide: 1.15 };   // a spreading shade tree
const WILLOW = { r0k: 0.032, trunk: [0.24, 0.32], spread: 1.05, levels: 3, leaf: 2.7, dens: 3.4, fill: 0.55, crook: 0.2, hang: 1.25, wide: 1.25 };   // a weeping willow
const SCRUBOAK = { r0k: 0.03, trunk: [0.3, 0.42], spread: 0.95, levels: 3, leaf: 1.5, dens: 3.2, fill: 0.7, crook: 0.3 };   // a small crooked oak of dry sand
const OAK = { r0k: 0.034, trunk: [0.2, 0.28], spread: 1.0, levels: 3, leaf: 1.9, dens: 3.3, fill: 0.85, crook: 0.2, wide: 1.5 };
const SNAG = { r0k: 0.022, trunk: [0.7, 0.9], spread: 0.95, levels: 2, crook: 0.25, dead: 1 };
// a thorn tree, bent over by the wind off the sea; gorse, low and dense
const THORN = { r0k: 0.03, trunk: [0.3, 0.42], spread: 1.0, levels: 3, leaf: 1.15, dens: 3.6, fill: 0.5, crook: 0.32, wide: 1.3, bend: 0.5 };
const GORSE = { r0k: 0.012, trunk: [0.2, 0.3], spread: 1.15, levels: 2, leaf: 0.72, dens: 6, fill: 0.32, crook: 0.3 };
const BUSH = { r0k: 0.014, trunk: [0.22, 0.36], spread: 1.05, levels: 2, leaf: 0.85, dens: 5, fill: 0.35, crook: 0.3 };

// ---------------------------------------------------------------- grasses and flowers (cards only)
function genGrass(tall) {
  const cards = [], n = ri(9, 14);
  for (let j = 0; j < n; j++) {
    const az = rnd() * TAU, el = rr(0.9, 1.5), r = rr(0, 0.14), len = (tall ? rr(0.5, 1.0) : rr(0.2, 0.55)), a2 = az + rr(-0.6, 0.6);
    cards.push({ b: [cos(a2) * r, -0.02, sin(a2) * r], d: [cos(az) * cos(el), sin(el), sin(az) * cos(el)], s: [-sin(az), 0, cos(az)], len, wid: rr(0.022, 0.04) * (tall ? 0.8 : 1),
      o: { rows: 3, droop: rr(0.15, 0.9), wf: (t) => 1 - 0.95 * pow(t, 1.7), nb: [0, 1, 0], nk: 0.5, ao0: 0.3, ao1: 1, sw0: 0, sw1: 1 } });
  }
  return { cards, h: 1, cr: 0.5 };
}
// sea oats: a clump of arching blades, and tall stems that each carry a flat, nodding seed head.
// Blades and stems use the pattern rows v < 0.5, seed heads v > 0.5
function genSeaOats() {
  const cards = [], n = ri(10, 16);
  for (let j = 0; j < n; j++) {
    const az = rnd() * TAU, el = rr(0.95, 1.45), r = rr(0, 0.12), len = rr(0.45, 0.95), a2 = az + rr(-0.6, 0.6);
    cards.push({ b: [cos(a2) * r, -0.02, sin(a2) * r], d: [cos(az) * cos(el), sin(el), sin(az) * cos(el)], s: [-sin(az), 0, cos(az)], len, wid: rr(0.013, 0.024),
      o: { rows: 3, droop: rr(0.2, 0.9), wf: (t) => 1 - 0.95 * pow(t, 1.7), nb: [0, 1, 0], nk: 0.5, ao0: 0.35, ao1: 1, sw0: 0, sw1: 1, v0: 0, v1: 0.45 } });
  }
  for (let j = ri(3, 6); j > 0; j--) {
    const az = rnd() * TAU, el = rr(1.25, 1.5), r = rr(0, 0.08), len = rr(1.05, 1.65), dr = rr(0.1, 0.3);
    const d = [cos(az) * cos(el), sin(el), sin(az) * cos(el)], s = [-sin(az), 0, cos(az)], b = [cos(az) * r, -0.02, sin(az) * r];
    cards.push({ b, d, s, len, wid: 0.011, o: { rows: 3, droop: dr, nb: [0, 1, 0], nk: 0.5, ao0: 0.5, sw0: 0, sw1: 1, v0: 0.2, v1: 0.45 } });
    // the head hangs from the tip, flat to the side
    const tip = [b[0] + d[0] * len, b[1] + d[1] * len - dr * len, b[2] + d[2] * len], hl = rr(0.17, 0.26), hd = vnorm([cos(az) * 0.8, -0.25, sin(az) * 0.8]);
    cards.push({ b: tip, d: hd, s: [0, 1, 0], len: hl, wid: hl * 0.3, o: { rows: 2, droop: 0.45, nb: [0, 1, 0], nk: 0.5, sw0: 1, sw1: 1.3, v0: 0.5, v1: 1 } });
  }
  return { cards, h: 1.6, cr: 0.7 };
}
// smooth cordgrass: the tall, dense grass of the salt marsh
function genCordgrass() {
  const cards = [], n = ri(15, 21);
  for (let j = 0; j < n; j++) {
    const az = rnd() * TAU, el = rr(1.1, 1.52), r = rr(0, 0.3), len = rr(0.55, 1.15), a2 = rnd() * TAU;
    cards.push({ b: [cos(a2) * r, -0.03, sin(a2) * r], d: [cos(az) * cos(el), sin(el), sin(az) * cos(el)], s: [-sin(az), 0, cos(az)], len, wid: rr(0.03, 0.05),
      o: { rows: 3, droop: rr(0.08, 0.45), wf: (t) => 1 - 0.95 * pow(t, 1.9), nb: [0, 1, 0], nk: 0.5, ao0: 0.3, ao1: 1, sw0: 0, sw1: 1 } });
  }
  return { cards, h: 1.2, cr: 0.6 };
}
// stems carry the pattern rows v < 0.5, flower heads v > 0.5
function genFlower(bell) {
  const cards = [], n = ri(2, 5);
  for (let j = 0; j < n; j++) {
    const az = rnd() * TAU, r = rr(0, 0.12), len = bell ? rr(0.2, 0.38) : rr(0.25, 0.6), el = rr(1.2, 1.5), d = [cos(az) * cos(el), sin(el), sin(az) * cos(el)], b = [cos(az) * r, -0.02, sin(az) * r], dr = bell ? rr(0.3, 0.7) : rr(0, 0.25);
    cards.push({ b, d, s: [-sin(az), 0, cos(az)], len, wid: 0.012, o: { rows: 2, droop: dr, nb: [0, 1, 0], nk: 0.5, ao0: 0.4, sw0: 0, sw1: 1, v0: 0, v1: 0.45 } });
    const tip = [b[0] + d[0] * len, b[1] + d[1] * len - dr * len, b[2] + d[2] * len], hs = bell ? rr(0.035, 0.05) : rr(0.045, 0.075), fa = rnd() * TAU;
    for (let k = 0; k < (bell ? 3 : 1); k++) {
      const p = bell ? [tip[0] - d[0] * k * 0.05, tip[1] - k * 0.045, tip[2] - d[2] * k * 0.05] : tip, fd = bell ? [cos(fa + k * 2) * 0.6, -0.8, sin(fa + k * 2) * 0.6] : [cos(fa), 0.25, sin(fa)];
      cards.push({ b: vadd(p, fd, -hs), d: fd, s: vnorm(vcross(fd, [0.3, 1, 0.2])), len: hs * 2, wid: hs * 2, o: { nb: [0, 1, 0], nk: 0.6, sw0: 1, sw1: 1, v0: 0.5, v1: 1 } });
    }
  }
  return { cards, h: 0.6, cr: 0.3 };
}

// ---------------------------------------------------------------- driftwood, the flagstick, tee markers
// a fallen trunk along +Y, laid down by its instance rotation; many still carry the torn-up root plate
function genLog() {
  const L = rr(3.5, 8), r0 = rr(0.18, 0.4), tubes = [], pts = [], n = 10, kn = rnd() * 20, bend = rr(-0.3, 0.3), root = rnd() < 0.6;
  for (let k = 0; k <= n; k++) { const t = k / n; pts.push([sin(t * 3 + kn) * 0.15 + bend * t * t * 2, (t - 0.5) * L, cos(t * 2.3 + kn) * 0.12]); }
  const rad = (k, an) => r0 * (1 - 0.42 * k / n) * (1 + 0.12 * cos(3 * an + k * 1.3 + kn) + 0.06 * cos(7 * an + k * 2.1)) * (root ? 1 + 1.5 * exp(-k / 0.9) * (0.5 + 0.5 * cos(5 * an + kn)) : 1);
  tubes.push({ pts, lvl: 0, cap: false, radf: rad, aux: () => 0.9 });
  // end faces
  for (const e of [0, n]) { const p = pts[e], q = pts[e ? n - 1 : 1], d = vnorm([p[0] - q[0], p[1] - q[1], p[2] - q[2]]);
    tubes.push({ pts: [vadd(p, d, -0.02), vadd(p, d, 0.03)], lvl: 0, radf: (k, an) => k ? 0.01 : rad(e, an) * 0.97, aux: () => 0.75, sides: [10, 6, 4] }); }
  if (root) for (let i = ri(4, 7); i > 0; i--) { // roots sticking out of the plate
    const az = rnd() * TAU, l = rr(0.5, 1.3) * r0 * 2.2, c = pts[0];
    tubes.push({ pts: [[c[0] + cos(az) * r0 * 0.8, c[1] + 0.1, c[2] + sin(az) * r0 * 0.8], [c[0] + cos(az) * (r0 + l * 0.6), c[1] - 0.15, c[2] + sin(az) * (r0 + l * 0.6)], [c[0] + cos(az) * (r0 + l), c[1] - rr(0.2, 0.6), c[2] + sin(az) * (r0 + l)]], lvl: 2, radf: (k) => 0.08 - k * 0.03, aux: () => 0.7 });
  }
  for (let i = ri(1, 5); i > 0; i--) { // broken branches
    const t = rr(0.25, 0.92), c = vlerp(pts[floor(t * n)], pts[floor(t * n) + 1], t * n - floor(t * n)), az = rnd() * TAU, l = rr(0.4, 1.8), r = r0 * (1 - 0.42 * t);
    tubes.push({ pts: [[c[0] + cos(az) * r * 0.6, c[1], c[2] + sin(az) * r * 0.6], [c[0] + cos(az) * (r + l), c[1] + rr(0.1, 0.6) * l, c[2] + sin(az) * (r + l)]], lvl: 2, radf: (k) => 0.07 - k * 0.04, aux: () => 0.8 });
  }
  return { tubes, r: r0, h: L, cr: L / 2 };
}
// the flagstick: a thin pole, and a flag that streams along +x (each hole turns it to its wind)
function genFlag(wx = 1, wz = 0) {
  const tubes = [{ pts: [[0, -0.25, 0], [0, 1.1, 0], [0, 2.3, 0]], lvl: 0, sides: [6, 5, 4], radf: () => 0.013, aux: () => 1 }];
  const cards = [{ b: [wx * 0.013, 2.08, wz * 0.013], d: [wx, 0, wz], s: [0, 1, 0], len: 0.56, wid: 0.36, fix: 1, o: { rows: 5, nb: [-wz, 0.3, wx], nk: 0.2, sw0: 0, sw1: 1, ao0: 1 } }];
  return { tubes, cards, r: 0, h: 2.4, cr: 0.6 };
}
// a run of dry stone wall, 4.2 m long along x: a rough-sided bank of stones, wider at the foot
function genWall() {
  const m = new Mesh(), nx = 9, ny = 3, sd = rr(0, 50), prof = [[0.36, -0.5], [0.34, 0.05], [0.27, 0.55], [0.2, 0.92]], R = [];
  for (let k = 0; k <= nx; k++) { const x = (k / nx - 0.5) * 4.2, ring = [];
    // up one face, over the cope, down the other
    for (let s = 0; s < 8; s++) { const q = s < 4 ? prof[s] : prof[7 - s], sg = s < 4 ? 1 : -1, n = (fbm(x * 1.7 + sd, q[1] * 2.2, sg * 3, 2) - 0.5) * 0.16;
      ring.push(m.v(x + (fbm(x * 2.3 + sd, q[1] * 3, sg, 2) - 0.5) * 0.12, q[1] + (s === 3 || s === 4 ? n * 0.8 : 0), sg * (q[0] + n), mix(0.6, 1, sstep(-0.2, 0.6, q[1])))); }
    R.push(ring); }
  for (let k = 0; k < nx; k++) for (let s = 0; s < 7; s++) m.quad(R[k][s], R[k + 1][s], R[k + 1][s + 1], R[k][s + 1]);
  for (const k of [0, nx]) { const c = m.v((k / nx - 0.5) * 4.2, 0.3, 0, 0.8); for (let s = 0; s < 7; s++) k ? m.tri(R[k][s], c, R[k][s + 1]) : m.tri(R[k][s], R[k][s + 1], c); }
  return { mesh: [m], r: 0.4, h: 1, cr: 2.2 };
}
// the lighthouse: a tapering tower, a gallery, the lantern and its cap
function genLighthouse() {
  const m = new Mesh();
  m.lathe([[3.3, -1.5, 0.6], [3.2, 0, 0.8], [2.75, 9, 1], [2.3, 19.4, 1], [3.0, 19.6, 1], [3.0, 20.2, 1], [1.75, 20.3, 1], [1.75, 22.4, 1], [2.1, 22.5, 1], [1.2, 23.6, 1], [0.15, 24.6, 1], [0, 24.7, 1]], 18);
  return { mesh: [m], r: 3.3, h: 25, cr: 3.5 };
}
// A house: two storeys (or one) under a pitched roof, a lower wing to one side, a chimney. The value stored next to
// the normal says what a face is: 1 wall, 0.5 roof, 0.2 chimney. It faces +z; windows and colours are drawn by the shader
function genHouse(v) {
  const m = new Mesh(), W = [11.5, 13, 10.5][v], D = [8, 8.6, 7.6][v], hW = v === 2 ? 3.1 : 5.7, rise = [2.5, 2.9, 2.2][v];
  const face = (a, b, c, d, ax) => { const i = [a, b, c, d].map((p) => m.v(p[0], p[1], p[2], ax)); m.quad(i[0], i[1], i[2], i[3]); };
  const block = (x0, x1, z0, z1, y1, rz, ax) => {     // walls up to y1, then a roof whose ridge runs along x and stands rz higher
    const y0 = -0.9, zm = (z0 + z1) / 2, o = 0.45, er = rz * o / ((z1 - z0) / 2);
    face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], ax); face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], ax);
    face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], ax); face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], ax);
    for (const x of [x0, x1]) { const a = m.v(x, y1, z0, ax), b = m.v(x, y1, z1, ax), c = m.v(x, y1 + rz, zm, ax); if (x === x0) m.tri(a, b, c); else m.tri(b, a, c); }
    face([x0 - o, y1 - er, z1 + o], [x1 + o, y1 - er, z1 + o], [x1 + o, y1 + rz, zm], [x0 - o, y1 + rz, zm], 0.5); face([x1 + o, y1 - er, z0 - o], [x0 - o, y1 - er, z0 - o], [x0 - o, y1 + rz, zm], [x1 + o, y1 + rz, zm], 0.5);
    face([x0 - o, y1 + rz - 0.12, zm], [x1 + o, y1 + rz - 0.12, zm], [x1 + o, y1 - er - 0.12, z1 + o], [x0 - o, y1 - er - 0.12, z1 + o], 0.5); face([x1 + o, y1 + rz - 0.12, zm], [x0 - o, y1 + rz - 0.12, zm], [x0 - o, y1 - er - 0.12, z0 - o], [x1 + o, y1 - er - 0.12, z0 - o], 0.5);
  };
  block(-W / 2, W / 2, -D / 2, D / 2, hW, rise, 1);
  if (v < 2) block(W / 2, W / 2 + 6.2, -D / 2 + 0.6, D / 2 - 1.4, 2.9, 1.6, 1);          // the wing
  { const x = -W * 0.28, y1 = hW + rise + 0.9, s = 0.5;                                   // the chimney
    face([x - s, hW, s], [x + s, hW, s], [x + s, y1, s], [x - s, y1, s], 0.2); face([x + s, hW, -s], [x - s, hW, -s], [x - s, y1, -s], [x + s, y1, -s], 0.2);
    face([x + s, hW, s], [x + s, hW, -s], [x + s, y1, -s], [x + s, y1, s], 0.2); face([x - s, hW, -s], [x - s, hW, s], [x - s, y1, s], [x - s, y1, -s], 0.2); face([x - s, y1, s], [x + s, y1, s], [x + s, y1, -s], [x - s, y1, -s], 0.2); }
  return { mesh: [m], r: 6, h: hW + rise, cr: 7 };
}
// Old masonry: a domed tomb on its plinth (0), a small pavilion of four pillars under a dome (1), a length of ruined
// wall (2). The value stored next to the normal: 1 a wall the shader cuts an arch into, 0.8 plain stone, 0.5 dome
function genTomb(v) {
  const m = new Mesh();
  const face = (a, b, c, d, ax) => { const i = [a, b, c, d].map((p) => m.v(p[0], p[1], p[2], ax)); m.quad(i[0], i[1], i[2], i[3]); };
  const box = (x0, x1, y0, y1, z0, z1, ax) => {
    face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], ax); face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], ax);
    face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], ax); face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], ax);
    face([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0.8);
  };
  const dome = (r, y, k) => { const P = []; for (let i = 0; i <= 7; i++) { const t = i / 7; P.push([r * cos(t * 1.5) * (1 + 0.06 * sin(t * 3.1)), y + r * k * sin(t * 1.5708), 0.5]); } P.push([0.12, y + r * k + 0.5, 0.5], [0, y + r * k + 0.9, 0.5]); m.lathe(P, 14); };
  if (v === 0) { box(-6.6, 6.6, -1, 0.9, -6.6, 6.6, 0.8); box(-4.6, 4.6, 0.9, 7.2, -4.6, 4.6, 1); box(-4.9, 4.9, 7.2, 7.7, -4.9, 4.9, 0.8); m.lathe([[3.7, 7.7, 0.8], [3.7, 9.1, 0.8], [3.5, 9.1, 0.5]], 8); dome(3.5, 9.1, 1.05);
    return { mesh: [m], r: 6.6, h: 14, cr: 7 }; }
  if (v === 1) { box(-2.7, 2.7, -1, 0.5, -2.7, 2.7, 0.8); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(sx * 2 - 0.24, sx * 2 + 0.24, 0.5, 3.4, sz * 2 - 0.24, sz * 2 + 0.24, 0.8); box(-2.6, 2.6, 3.4, 3.8, -2.6, 2.6, 0.8); dome(2.0, 3.8, 0.95);
    return { mesh: [m], r: 2.8, h: 6.5, cr: 3 }; }
  // the wall: a row of blocks of uneven height, as the top has fallen away
  const sd = rr(0, 50); for (let k = 0; k < 7; k++) { const x0 = -5.6 + k * 1.6, hh = 2.2 + 3.2 * fbm2(k * 0.7 + sd, 1.3, 2, 80) + (abs(k - 3) < 2 ? 1.6 : 0); box(x0, x0 + 1.6, -1, hh, -0.5, 0.5, 1); }
  return { mesh: [m], r: 5.6, h: 6, cr: 6 };
}
// The soft shadow an animal stands on: a card flat on the ground under it (animals move, so they are left out of the
// shadows baked into a hole). It is told apart from other cards by its random number, set to 0.999
const blob = (z0, len, wid) => ({ b: [0, 0.05, z0], d: [0, 0, 1], s: [1, 0, 0], len, wid, imp: 0, fix: 1, o: { rnd: 0.999, nb: [0, 1, 0], nk: 1, ao0: 1, ao1: 1, sw0: 0, sw1: 0 } });
// A peacock, its train trailing behind it, or (fan) raised in a half circle. The value stored next to the normal says
// what a part is, for its colour and for how it moves: 1 the blue of neck and breast, 0.6 the green of the train,
// 0.3 a leg (the vertex shader swings it from the hip), 0.2 the beak. It faces +z
function genPeacock(fan) {
  const m = new Mesh(), cards = [blob(fan ? -0.55 : -1.5, fan ? 1.1 : 2.1, fan ? 1.5 : 0.6)];
  m.add(icosphere(1, (x, y, z) => [x * 0.16, y * 0.17 + 0.52, z * 0.29 - 0.02, 1]));
  m.tube([[0, 0.6, 0.2], [0, 0.82, 0.3], [0, 0.98, 0.3], [0, 1.04, 0.35]], (k) => [0.07, 0.05, 0.04, 0.034][k], 6, true, () => 1);
  m.add(icosphere(1, (x, y, z) => [x * 0.045, y * 0.045 + 1.05, z * 0.06 + 0.39, 1]));
  m.tube([[0, 1.04, 0.44], [0, 1.03, 0.5]], (k) => [0.015, 0.004][k], 4, true, () => 0.2);
  for (const s of [-1, 1]) m.tube([[s * 0.07, 0.42, 0], [s * 0.07, 0.2, 0.03], [s * 0.07, 0, 0]], 0.014, 4, true, () => 0.3);
  if (fan) cards.push({ b: [0, 0.42, -0.2], d: [0, 0.97, -0.24], s: [1, 0, 0], len: 1.15, wid: 2.3, imp: 0, fix: 1, o: { rnd: 0.5, nb: [0, 0.3, 1], nk: 0.3, ao0: 1, ao1: 1, sw0: 0, sw1: 0.1 } });
  else m.tube([[0, 0.54, -0.24], [0, 0.34, -0.75], [0, 0.14, -1.3], [0, 0.04, -1.9]], (k, an) => [0.12, 0.17, 0.15, 0.03][k] * (0.4 + 0.6 * abs(cos(an))), 6, true, () => 0.6);
  return { mesh: [m], cards, r: 0.3, h: 1.1, cr: 0.6 };
}
// A spotted deer, standing: a hind, or (stag) with antlers. Next to the normal: 1 body, 0.9 neck, head and ears (the
// vertex shader lowers them from the shoulder, to graze), 0.8 tail, 0.4 a leg (it swings from the hip), 0.2 antlers
// (which go with the head). The shader has the hip, shoulder and leg positions used here: change both together
function genDeer(stag) {
  const m = new Mesh(), hb = 0.78, nk = [[0, hb + 0.08, 0.42], [0, hb + 0.38, 0.6], [0, hb + 0.6, 0.66]], hd = nk[2];
  m.add(icosphere(2, (x, y, z) => [x * 0.24, y * 0.26 + hb, z * 0.56, 1]));
  m.tube(nk, (k) => [0.13, 0.09, 0.07][k], 6, true, () => 0.9);
  m.tube([[0, hd[1], hd[2] - 0.05], [0, hd[1] - 0.02, hd[2] + 0.11], [0, hd[1] - 0.04, hd[2] + 0.22]], (k) => [0.075, 0.06, 0.032][k], 6, true, () => 0.9);
  for (const s of [-1, 1]) {
    m.tube([[s * 0.06, hd[1] + 0.05, hd[2] - 0.03], [s * 0.15, hd[1] + 0.16, hd[2] - 0.07]], (k) => [0.035, 0.012][k], 4, true, () => 0.9);
    for (const zf of [0.36, -0.4]) m.tube([[s * 0.12, hb - 0.12, zf], [s * 0.12, 0.38, zf + (zf > 0 ? 0.02 : -0.05)], [s * 0.12, 0, zf]], (k) => [0.06, 0.03, 0.022][k], 5, true, () => 0.4);
    if (stag) { m.tube([[s * 0.05, hd[1] + 0.08, hd[2] - 0.04], [s * 0.16, hd[1] + 0.35, hd[2] - 0.12], [s * 0.2, hd[1] + 0.62, hd[2] - 0.02]], 0.014, 4, true, () => 0.2); m.tube([[s * 0.13, hd[1] + 0.27, hd[2] - 0.1], [s * 0.2, hd[1] + 0.36, hd[2] + 0.06]], 0.011, 4, true, () => 0.2); }
  }
  m.tube([[0, hb + 0.08, -0.5], [0, hb - 0.06, -0.6]], (k) => [0.035, 0.015][k], 4, true, () => 0.8);
  return { mesh: [m], cards: [blob(-0.8, 1.65, 0.9)], r: 0.35, h: 1.4, cr: 0.8 };
}
// a boulder
function genRock() {
  const sd = rr(0, 90), sx = rr(0.8, 1.35), sy = rr(0.5, 0.9), sz = rr(0.8, 1.35);
  return { mesh: [icosphere(2, (x, y, z) => { const k = 0.7 + 0.65 * fbm(x * 1.3 + sd, y * 1.3, z * 1.3, 3); return [x * k * sx, y * k * sy + 0.12, z * k * sz, mix(0.55, 1, sstep(-0.6, 0.5, y))]; })], r: 0.9, h: 1, cr: 1.1 };
}
function genMarker() { return { mesh: [icosphere(2, (x, y, z) => [x * 0.06, y * 0.06 + 0.05, z * 0.06, 1])], r: 0.06, h: 0.2, cr: 0.1 }; }

// ---------------------------------------------------------------- the models, made once and shared by every hole
function makeModels() {
  rseed(30); MODELS.length = 0;
  // Trees and other things seen from afar switch detail by distance: ld = [near, mid, far limit]
  const TL = [70, 170, 1e4], ML = [40, 110, 320], ALL = [1e4, 1e4, 1e4];
  const reg = (n, f) => { const a = []; for (let i = 0; i < n; i++) a.push(f(i)); return a; };
  // every kind of thing there is; a course grows only the trees and props it names, and all of the rest
  const G = {
    palm: () => reg(6, (i) => bake(genPalmetto(mix(3.2, 9, (i + rnd()) / 6)), 1, 7, 'palmetto', TL)),
    oak: () => reg(4, (i) => bake(genBroad(mix(9, 13, (i + rnd()) / 4), OAK), 3, 1, 'oak', TL)),
    pine: () => reg(3, (i) => bake(genPine(mix(15, 22, (i + rnd()) / 3)), 2, 5, 'pine', TL)),
    myrtle: () => reg(4, (i) => bake(genBroad(mix(1.7, 3.3, (i + rnd()) / 4), BUSH), 3, 6, 'myrtle', ML)),
    thorn: () => reg(4, (i) => bake(genBroad(mix(3.4, 5.6, (i + rnd()) / 4), THORN), 3, 1, 'thorn', TL)),
    gorse: () => reg(4, (i) => bake(genBroad(mix(1.0, 2.1, (i + rnd()) / 4), GORSE), 3, 13, 'gorse', ML)),
    snag: () => reg(3, (i) => bake(genBroad(mix(3.5, 7, (i + rnd()) / 3), SNAG), 6, 0, 'snag', TL)),
    log: () => reg(4, () => bake(genLog(), 6, 0, 'log', ML)),
    wall: () => reg(3, () => bake(genWall(), 5, 0, 'wall', ML)),
    light: () => [bake(genLighthouse(), 10, 0, 'light', ALL)],
    maple: () => reg(5, (i) => bake(genBroad(mix(12, 18, (i + rnd()) / 5), MAPLE), 3, 14, 'maple', TL)),
    hemlock: () => reg(3, (i) => bake(genPine(mix(12, 19, (i + rnd()) / 3), { cb: 0.13, n: 24, tap: 0.86, len: 1.1, droop: 1 }), 2, 15, 'hemlock', TL)),
    rock: () => reg(4, () => bake(genRock(), 5, 0, 'rock', ML)),
    shade: () => reg(5, (i) => bake(genBroad(mix(9, 15, (i + rnd()) / 5), SHADE), 3, 16, 'shade', TL)),
    willow: () => reg(3, (i) => bake(genBroad(mix(8, 11, (i + rnd()) / 3), WILLOW), 3, 16, 'willow', TL)),
    house: () => reg(3, (i) => bake(genHouse(i), 11, 0, 'house', ALL)),
    kikar: () => reg(4, (i) => bake(genBroad(mix(5, 8.5, (i + rnd()) / 4), KIKAR), 3, 6, 'kikar', TL)),
    tomb: () => reg(3, (i) => bake(genTomb(i), 12, 0, 'tomb', ALL)),
    peacock: () => [bake(genPeacock(0), 13, 18, 'peacock', ML), bake(genPeacock(1), 13, 17, 'peacock', ML)],
    deer: () => [bake(genDeer(0), 14, 18, 'deer', ML), bake(genDeer(1), 14, 18, 'deer', ML)],
    blackjack: () => reg(4, (i) => bake(genBroad(mix(4.5, 8, (i + rnd()) / 4), SCRUBOAK), 3, 14, 'blackjack', TL)),
    flag: () => [bake(genFlag(), 8, 12, 'flag', ALL)],
    marker: () => [bake(genMarker(), 9, 0, 'marker', ML)],
    // ground cover: one level of detail, drawn near the camera only
    oats: () => reg(4, () => bake(genSeaOats(), 0, 9, 'oats')),
    dgrass: () => reg(3, () => bake(genGrass(1), 0, 10, 'dgrass')),
    grass: () => reg(3, () => bake(genGrass(0), 0, 3, 'grass')),
    cord: () => reg(3, () => bake(genCordgrass(), 0, 11, 'cord')),
    flower: () => reg(2, () => bake(genFlower(0), 0, 4, 'flower')),
  };
  const M = {}, always = ['flag', 'marker', 'oats', 'dgrass', 'grass', 'cord', 'flower'];
  for (const k in G) if (TH.models.includes(k) || always.includes(k)) M[k] = G[k]();
  return M;
}

// ---------------------------------------------------------------- where everything stands on the hole being built
function growCoast(T, M) {
  const zone = T.zone;
  rseed(30);
  const big = [];                                   // things with levels of detail: 12 floats each (instance record)
  const nCells = CELLS * CELLS, small = MODELS.map(() => Array.from({ length: nCells }, () => []));
  const cellOf = (x, z) => clamp(floor((x + HW) / CELLW), 0, CELLS - 1) + CELLS * clamp(floor((z + HW) / CELLW), 0, CELLS - 1);
  const coll = [];                                  // x, z, radius: what the walker goes around
  const cover = new Float32Array(512 * 512);
  const splat = (x, z, R, w) => {
    const cx = (x + HW) / (2 * HW) * 512, cz = (z + HW) / (2 * HW) * 512, rp = R / (2 * HW) * 512;
    for (let j = max(0, floor(cz - rp)); j <= min(511, cz + rp); j++) for (let i = max(0, floor(cx - rp)); i <= min(511, cx + rp); i++) {
      const d = hypot(i + 0.5 - cx, j + 0.5 - cz) / rp; if (d < 1) cover[i + 512 * j] = max(cover[i + 512 * j], w * (1 - d * d * d));
    }
  };
  // instance record: position + scale, rotation, [seed, material + 16 * card kind, fade distance, 1]
  const inst = (m, x, y, z, sc, q, far = 0) => [x, y, z, sc, q[0], q[1], q[2], q[3], rnd(), MODELS[m].mat + 16 * MODELS[m].kind, far, 1, m];
  const put = (m, x, y, z, sc, q, far) => { small[m][cellOf(x, z)].push(...inst(m, x, y, z, sc, q, far).slice(0, 12)); };
  const hashG = new Map(), hk = (x, z) => floor(x / 5) * 4096 + floor(z / 5);
  const crowded = (x, z, r) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = hashG.get(hk(x + i * 5, z + j * 5)); if (a) for (let k = 0; k < a.length; k += 3) if (hypot(x - a[k], z - a[k + 1]) < r + a[k + 2]) return true; } return false; };
  const claim = (x, z, r) => { const k = hk(x, z); let a = hashG.get(k); if (!a) hashG.set(k, a = []); a.push(x, z, r); };
  const upright = (lean = 0.05) => qMul(qAxis(rr(-1, 1), 0, rr(-1, 1), rr(0, lean)), qAxis(0, 1, 0, rnd() * TAU));
  // on the ground, tilted with the slope
  const onGround = (x, z, k = 1) => { const dx = gh(x + 0.5, z) - gh(x - 0.5, z), dz = gh(x, z + 0.5) - gh(x, z - 0.5), l = hypot(dx * k, 1, dz * k); return qMul(qFromY(-dx * k / l, 1 / l, -dz * k / l), qAxis(0, 1, 0, rnd() * TAU)); };
  const sand = (x, z) => SANDF[fidx(x, z)], marsh = (x, z) => MARF[fidx(x, z)];
  // how far (x, z) is from the game: the line of play, the green and its bunkers, the tee, the apron
  const gap = HO.trees.gap || (HO.land ? 31 : 26);
  // (in a forest, a wedge is also left clear on the sunward side of the tee and of the green, or they would lie in shade all day)
  const sb = sunOf(HN)[0], sx = cos(sb), sz = sin(sb), sunny = (x, z, c, R) => { const dx = x - c[0], dz = z - c[1], l = hypot(dx, dz); return l - R * sstep(0.5, 0.88, (dx * sx + dz * sz) / (l + 1e-6)); };
  const play = (x, z) => { let d = min(-sdGreen(x, z) - 13, -sdBunk(x, z) - 5, -sdMown(x, z) - 6, hypot(x - TEE[0], z - TEE[1]) - (HO.land ? 24 : 13));
    if (HO.land) d = min(d, sunny(x, z, TEE, 62), sunny(x, z, GRN, 58)); for (let i = 1; i < AP.length; i++) d = min(d, sdSeg(x, z, AP[i - 1][0], AP[i - 1][1], AP[i][0], AP[i][1]) - gap); return d; };
  const cut = (x, z) => max(sdGreen(x, z) + 1.5, sdMown(x, z) + 0.4, sdBunk(x, z) + 0.9);   // > 0 on anything mown or raked

  const tree = (sp, x, z, sc) => {
    const m = pick(M[sp]), md = MODELS[m], rad = md.r * sc, hy = gh(x, z);
    if (crowded(x, z, rad + 1.1)) return false;
    claim(x, z, rad + 1.1);
    // (a thorn keeps its bend into the wind; everything else stands any way round)
    big.push(inst(m, x, hy - 0.1, z, sc, sp === 'thorn' ? qAxis(0, 1, 0, atan2(-HO.wind[1], HO.wind[0]) + rr(-0.3, 0.3)) : upright(sp === 'snag' ? 0.3 : sp === 'palm' ? 0.03 : 0.06)));
    if (!TH.bushes.includes(sp)) coll.push(x, z, rad * 1.2 + 0.28);
    if (sp !== 'snag') splat(x, z, md.cr * sc * 1.1, sp === 'oak' ? 1 : sp === 'palm' ? 0.55 : 0.7);
    return true;
  };
  // which tree of a running-share list a throw u picks
  const pk = (L, u) => { for (const e of L) if (u < e[1]) return e[0]; return L[L.length - 1][0]; };
  // specimen trees: set by hand where a hole says so, otherwise palmettos behind the green and beside the tee
  rseed(31);
  let spec = HO.trees.spec;
  if (!spec) {
    spec = []; if (TH.spec) { const n = AP.length, a = AP[n - 2], l = hypot(GRN[0] - a[0], GRN[1] - a[1]), dx = (GRN[0] - a[0]) / l, dz = (GRN[1] - a[1]) / l;
    for (let i = 0; i < 5; i++) { const f = HO.green.r + rr(9, 20), s = rr(-17, 17); spec.push([TH.spec, GRN[0] + dx * f - dz * s, GRN[1] + dz * f + dx * s, rr(0.85, 1.15)]); }
    for (let i = 0; i < 3; i++) { const f = rr(11, 16), s = (i - 1) * rr(7, 10); spec.push([TH.spec, TEE[0] - TDX * f - TDZ * s, TEE[1] - TDZ * f + TDX * s, rr(0.85, 1.1)]); } }
  }
  for (const [sp, x, z, sc] of spec) if (gh(x, z) > 0.9 && cut(x, z) < -2) tree(sp, x, z, sc);
  // houses beside a neighbourhood hole (the walker goes round them)
  const HS = (HO.land && M.house && T.houses) || [];
  for (const s of HS) { big.push(inst(M.house[s[3] % M.house.length], s[0], gh(s[0], s[1]) - 0.05, s[1], 1, qAxis(0, 1, 0, s[2]))); for (let k = -1; k <= 1; k++) coll.push(s[0] + cos(s[2]) * k * 3.8, s[1] - sin(s[2]) * k * 3.8, 4.8); }
  // old tombs, pavilions and walls, where a hole has them
  const RU = (HO.land && M.tomb && HO.ruins) || [];
  for (const s of RU) { const md = MODELS[M.tomb[s[2]]], sc = s[4] || 1; big.push(inst(M.tomb[s[2]], s[0], gh(s[0], s[1]) - 0.25, s[1], sc, qAxis(0, 1, 0, s[3])));
    if (s[2] === 2) for (let k = -2; k <= 2; k++) coll.push(s[0] + cos(s[3]) * k * 2.4 * sc, s[1] - sin(s[3]) * k * 2.4 * sc, 1.5); else coll.push(s[0], s[1], (s[2] ? 2.9 : 6.9) * sc); }
  if (HO.land) {
    // --- a mountain forest: hardwoods in their autumn colours, dark hemlock in groves and along the water, with
    // clearings; none where the hole is played, on bare rock or in a stream
    const G = 6.2, n = floor(234 / G);
    for (let gz = -n; gz < n; gz++) for (let gx = -n; gx < n; gx++) {
      const x = (gx + rnd()) * G, z = (gz + rnd()) * G, h = gh(x, z);
      if (h < 0.7 || play(x, z) < 0 || strm(x, z) > -2.4 || flat(x, z) < 0.66 || (HO.trees.top && h > HO.trees.top - 9 * rnd())) continue;   // (top: no trees above this height)
      if (HS.length && HS.some((s) => hypot(x - s[0], z - s[1]) < 13.5)) continue;
      if (RU.some((s) => hypot(x - s[0], z - s[1]) < (s[2] ? 7 : 12) * (s[4] || 1))) continue;
      const open = sstep(0.32, 0.48, fbm2(x * 0.011 + 4, z * 0.011, 3, 20));
      if (rnd() > min(0.62 * HO.trees.k * (0.2 + 0.8 * open), 0.95)) continue;
      const byWater = sstep(20, 5, wdist(x, z)), grove = sstep(0.56, 0.7, fbm2(x * 0.016 + 9, z * 0.016, 2, 21));
      tree(pk(rnd() < max(0.55 * byWater, 0.8 * grove) ? TH.mix.ham : TH.mix.up, rnd()), x, z, rr(0.8, 1.25));
    }
    // laurel: thickets along the streams and at the edge of the woods
    rseed(32);
    for (let i = 0; i < 3000; i++) {
      const x = rr(-230, 230), z = rr(-230, 230), h = gh(x, z), pl = play(x, z);
      if (h < 0.7 || pl < -9 || cut(x, z) > -3 || strm(x, z) > -1.6 || flat(x, z) < 0.6) continue;
      if (rnd() > max(0.7 * sstep(16, 4, wdist(x, z)), 0.4 * sstep(16, 0, pl) * sstep(0.45, 0.6, fbm2(x * 0.03, z * 0.03, 2, 23))) * (HO.trees.scrub || 1)) continue;
      const m = pick(M[TH.scrub]), sc = rr(0.8, 1.4);
      if (crowded(x, z, 0.8)) continue;
      claim(x, z, 0.7);
      big.push(inst(m, x, h - 0.05, z, sc, upright(0.1))); splat(x, z, MODELS[m].cr * sc, 0.35);
    }
    // spotted deer in small herds in the rough beside the fairway, and peacocks: by the ruins, at the edge of the
    // fairway, one near the tee and one, its fan up, near the green
    if (M.deer) {
      rseed(34); const tot = APL[APL.length - 1];
      const beast = (m, x, z, yaw, sc) => { if (gh(x, z) < 0.6 || sdGreen(x, z) > -4 || sdBunk(x, z) > -2 || crowded(x, z, 0.5)) return false; claim(x, z, 0.5); big.push(inst(m, x, gh(x, z), z, sc, qAxis(0, 1, 0, yaw))); return true; };
      for (let hN = 0; hN < 4; hN++) {
        alongAt(rr(0.2, 0.85) * tot); const sd = rnd() < 0.5 ? -1 : 1, off = rr(20, 34), cx = P2[0] - HDZ * sd * off, cz = P2[1] + HDX * sd * off, face = rnd() * TAU, n = ri(3, 6);
        if (sdMown(cx, cz) > -3) continue;
        for (let k = 0; k < n; k++) beast(M.deer[k === 0 ? 1 : (rnd(), 0)], cx + rr(-6, 6), cz + rr(-6, 6), face + rr(-0.9, 0.9), rr(0.85, 1.05) * (k === 0 ? 1.12 : 1));
      }
      const pea = (x, z, fan) => beast(M.peacock[fan ? 1 : 0], x, z, rnd() * TAU, rr(0.95, 1.15));
      pea(TEE[0] + TDX * 14 - TDZ * 7, TEE[1] + TDZ * 14 + TDX * 7, 0);
      { const a = rnd() * TAU, d = HO.green.r + 7; pea(GRN[0] + cos(a) * d, GRN[1] + sin(a) * d, 1); }
      for (const s of RU) for (let k = 0; k < 2; k++) { const a = rnd() * TAU, d = (s[2] ? 4.5 : 9.5) * (s[4] || 1) + rr(0, 4); pea(s[0] + cos(a) * d, s[1] + sin(a) * d, rnd() < 0.3); }
      for (let k = 0; k < 4; k++) { alongAt(rr(0.15, 0.9) * tot); const sd = rnd() < 0.5 ? -1 : 1, off = rr(8, 17); pea(P2[0] - HDZ * sd * off, P2[1] + HDX * sd * off, rnd() < 0.25); }
    }
    // boulders: in and beside the streams, most where the water falls
    rseed(33);
    const rock = (x, z, sc) => { if (cut(x, z) > -2 || crowded(x, z, sc * 0.6)) return; claim(x, z, sc * 0.6); big.push(inst(pick(M.rock), x, gh(x, z) - 0.15 * sc, z, sc, qAxis(0, 1, 0, rnd() * TAU))); if (sc > 0.7) coll.push(x, z, sc * 0.8); };
    if (M.rock) for (const P of T.streams) for (let i = 1; i < P.length; i++) {
      const p = P[i], fall = sstep(0.25, 1.2, (P[i - 1][3] - p[3]) / 2.5);
      for (let k = 0; k < 3; k++) if (rnd() < 0.2 + 0.5 * fall) { const a = rnd() * TAU, d = p[2] * rr(0.7, 2.4); rock(p[0] + cos(a) * d, p[1] + sin(a) * d, rr(0.35, 1.0) * (1 + fall)); }
    }
  } else {
  // maritime forest: a jittered grid thinned by a density field. Live oak, palmetto and pine on the upland, palmetto
  // and wax myrtle towards the dunes, none where the hole is played
  const G = 4;
  for (let gz = -58; gz < 58; gz++) for (let gx = -58; gx < 58; gx++) {
    const x = (gx + rnd()) * G, z = (gz + rnd()) * G, h = gh(x, z);
    if (h < 0.95 || play(x, z) < 0) continue;
    const zo = zone(x, z), dO = zo.dO, im = zo.im, sd = sand(x, z), ham = HO.ham.some((c) => hypot(x - c[0], z - c[1]) < c[2]);
    if (dO < 70 || lagQ(x, z) < 1.25 || (marsh(x, z) > 0.3 && !ham)) continue;
    // thick at both ends of the island and along the marsh, clumps elsewhere
    const f = max(sstep(0.45, 0.62, fbm2(x * 0.014, z * 0.014, 3, 20)), sstep(105, 135, abs(x)), sstep(0.25, 0.6, im) * sstep(1, 0.75, im) * 0.9, ham ? 1 : 0, HO.trees.k > 2 ? 0.8 : 0);
    if (rnd() > min(f * (1 - 0.8 * sd) * 0.42 * HO.trees.k, 0.92)) continue;
    const u = rnd(), sp = pk(ham ? TH.mix.ham : dO < 100 || sd > 0.3 ? TH.mix.dune : TH.mix.up, u);
    tree(sp, x, z, rr(0.8, 1.2) * (sp === 'oak' && rnd() < 0.15 ? 1.3 : 1));
  }
  // wax myrtle scrub in thickets behind the dunes and along the edges
  rseed(32);
  for (let i = 0; i < 5200; i++) {
    const x = rr(-225, 225), z = rr(-150, 110), h = gh(x, z);
    if (h < 1.1 || play(x, z) < -10 || cut(x, z) > -3) continue;
    const zo = zone(x, z);
    if (zo.dO < 66 || marsh(x, z) > 0.4 || rnd() > sstep(0.5, 0.66, fbm2(x * 0.025, z * 0.025, 2, 23)) * (0.25 + 0.75 * sstep(130, 80, zo.dO)) * 0.5 * (HO.trees.scrub || 1)) continue;
    const m = pick(M[TH.scrub]), sc = rr(0.7, 1.25);
    if (crowded(x, z, 0.8)) continue;
    claim(x, z, 0.7);
    big.push(inst(m, x, h - 0.05, z, sc, upright(0.1))); splat(x, z, MODELS[m].cr * sc, 0.35);
  }
  // driftwood: bleached trunks at the foot of the dunes and on the points, a few dead trees still standing
  rseed(33);
  for (let i = 0; i < 400 && big.length < 5000; i++) {
    const x = rr(-225, 225), z = rr(-60, 110), zo = zone(x, z), h = gh(x, z);
    if (zo.dO < 20 || zo.dO > 44 || h < 0.9 || rnd() > 0.09 || HO.shore.cliff) continue;
    if (rnd() < 0.25) { tree('snag', x, z, rr(0.8, 1.3)); continue; }
    const m = pick(M.log), md = MODELS[m], yaw = rnd() * TAU, hl = md.h / 2;
    if (crowded(x, z, 1)) continue;
    const ax = x - cos(yaw) * hl, az = z - sin(yaw) * hl, bx = x + cos(yaw) * hl, bz = z + sin(yaw) * hl, ya = gh(ax, az), yb = gh(bx, bz), d = vnorm([bx - ax, yb - ya, bz - az]);
    big.push(inst(m, x, max(h, (ya + yb) / 2) + md.r * 0.35, z, 1, qMul(qFromY(d[0], d[1], d[2]), qAxis(0, 1, 0, rnd() * TAU))));
    for (let t = -hl; t <= hl; t += 0.45) coll.push(x + d[0] * t, z + d[2] * t, md.r * 0.8 + 0.2);
    claim(x, z, 1.2);
  }
  }
  // the flagstick in the cup, its flag turned downwind, and two markers on the tee
  big.push(inst(M.flag[0], PIN[0], gh(PIN[0], PIN[1]), PIN[1], 1, qAxis(0, 1, 0, atan2(-HO.wind[1], HO.wind[0]))));
  for (const s of [-1, 1]) { const x = TEE[0] + TDX * 1.2 - TDZ * 2.3 * s, z = TEE[1] + TDZ * 1.2 + TDX * 2.3 * s; big.push(inst(M.marker[0], x, gh(x, z), z, 1, [0, 0, 0, 1])); }

  // dry stone walls, laid along the lines a hole gives, a run at a time, stepping with the ground
  if (M.wall) for (const w of HO.walls) {
    const L = hypot(w[2] - w[0], w[3] - w[1]), n = max(1, round(L / 4.1)), q = qAxis(0, 1, 0, atan2(-(w[3] - w[1]), w[2] - w[0]));
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = mix(w[0], w[2], t), z = mix(w[1], w[3], t), h = gh(x, z);
      if (h < 0.9 || cut(x, z) > -1.5 || lagQ(x, z) < 1.2 || flat(x, z) < 0.8) continue;
      big.push(inst(pick(M.wall), x, h - 0.12, z, 1, q)); for (let k = -1; k <= 1; k++) coll.push(x + (w[2] - w[0]) / L * k * 1.4, z + (w[3] - w[1]) / L * k * 1.4, 0.75); }
  }
  // the lighthouse
  if (M.light && HO.light) { const [x, z] = HO.light; big.push(inst(M.light[0], x, gh(x, z) - 0.6, z, 1, [0, 0, 0, 1])); coll.push(x, z, 3.6); }

  // --- ground cover (Medium and Low keep every 2nd / 4th)
  let nth = 0;
  const thin = () => !(nth++ % THIN);
  rseed(35);
  for (let gz = -230; gz < 230; gz++) for (let gx = -240; gx < 240; gx++) { // sea oats and dune grass: on the dunes, in the waste, thin on the upper beach
    const x = (gx + rnd()) * 0.95, z = (gz + rnd()) * 0.95, h = gh(x, z);
    if (h < 1.25 || sand(x, z) < 0.5 || cut(x, z) > 0) continue;
    // (inland it is wiregrass: tufts all through the sand)
    const zo = HO.land ? null : zone(x, z), dune = HO.land ? 0.42 : sstep(0.5, 1.6, zo.dune) + 0.5 * T.waste(x, z), nz = fbm2(x * 0.08, z * 0.08, 2, 25);
    const f = (0.22 + 0.7 * sstep(0.36, 0.58, nz)) * max(dune, 0.3) * (HO.land ? 1 : sstep(30, 44, zo.dO));
    if (rnd() > f || !thin()) continue;
    if (rnd() < 0.55 && !HO.land) put(pick(M.oats), x, h, z, rr(0.75, 1.3) * (1 + LV * 0.15), onGround(x, z, 0.4), 150);
    else put(pick(M.dgrass), x, h, z, rr(0.7, 1.15) * (1 + LV * 0.2), onGround(x, z, 0.6), 70);
  }
  rseed(36);
  for (let gz = -330; gz < 330; gz++) for (let gx = -480; gx < 480; gx++) { // rough: thick on the upland, kept short beside the cut turf
    const x = (gx + rnd()) * 0.46, z = (gz + rnd()) * 0.46, h = gh(x, z);
    if (h < 0.9) continue;
    const c = cut(x, z); if (c > 0) continue;
    // (inland, where all the map is land: little grows under the trees, and far from the hole it is left thin)
    if (HO.land && (cover[clamp(((x + HW) / (2 * HW) * 512) | 0, 0, 511) + 512 * clamp(((z + HW) / (2 * HW) * 512) | 0, 0, 511)] > 0.4 || strm(x, z) > -0.4 || (c < -45 && rnd() < 0.75) || flat(x, z) < 0.74 || (TH.th[2] < 0 && rnd() < 0.72))) continue;   // (and a lawn is kept short)
    const sd = sand(x, z), mr = marsh(x, z);
    if (sd > 0.55 || mr > 0.5) continue;
    if (rnd() > 0.8 * (1 - sd) * (0.6 + 0.4 * sstep(0.35, 0.6, fbm2(x * 0.06, z * 0.06, 2, 26))) || !thin()) continue;
    const tall = rnd() < (0.1 + 0.42 * max(TH.th[2], 0)) * sstep(-3, -9, c) * (TH.th[2] < 0 ? 0.2 : 1);   // a dry course lets its rough grow long and pale
    put(pick(tall ? M.dgrass : M.grass), x, h, z, rr(0.7, 1.3) * mix(0.6, 1, sstep(-1, -5, c)) * (1 + LV * 0.25), onGround(x, z, 0.7), 58);
  }
  rseed(37);
  for (let gz = -200; gz < 60; gz++) for (let gx = -290; gx < 290; gx++) { // cordgrass: the marsh, and the banks of the lagoon
    const x = (gx + rnd()) * 0.8, z = (gz + rnd()) * 0.8, h = gh(x, z);
    if (h < 0.04 || h > 1.2 || marsh(x, z) < 0.45 || cut(x, z) > -2) continue;
    if (rnd() > 0.78 || !thin()) continue;
    put(pick(M.cord), x, h, z, rr(1.0, 1.75) * (1 + LV * 0.2), onGround(x, z, 0.3), 95);
  }
  rseed(38);
  for (let gz = -160; gz < 110; gz++) for (let gx = -220; gx < 220; gx++) { // flowers behind the dunes and through the rough
    const x = (gx + rnd()) * 1.0, z = (gz + rnd()) * 1.0, h = gh(x, z);
    if (h < 1.3 || cut(x, z) > -1 || marsh(x, z) > 0.3) continue;
    if (HO.land && (flat(x, z) < 0.74 || strm(x, z) > -0.5)) continue;
    if (rnd() < 0.2 * sstep(0.52, 0.68, fbm2(x * 0.09, z * 0.09, 2, 28)) * sstep(40, 70, zone(x, z).dO) && thin()) put(pick(M.flower), x, h, z, rr(0.8, 1.3), onGround(x, z, 0.5), 50);
  }

  // --- canopy cover: soften the crown footprints
  const tmp = new Float32Array(512 * 512);
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) tmp[i + 512 * j] = (cover[max(i - 1, 0) + 512 * j] + cover[i + 512 * j] * 2 + cover[min(i + 1, 511) + 512 * j]) / 4;
    for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) cover[i + 512 * j] = (tmp[i + 512 * max(j - 1, 0)] + tmp[i + 512 * j] * 2 + tmp[i + 512 * min(j + 1, 511)]) / 4;
  }
  // ground map: r canopy cover, g marsh, b natural sand, a how open the water is to the sea
  const gm = new Uint8Array(512 * 512 * 4);
  for (let i = 0; i < 512 * 512; i++) { gm[i * 4] = cover[i] * 255; gm[i * 4 + 1] = HO.land ? clamp(0.5 + STRF[i] / 8, 0, 1) * 255 : MARF[i] * 255;   /* (inland: how far into a stream) */ gm[i * 4 + 2] = SANDF[i] * 255; gm[i * 4 + 3] = EXPF[i] * 255; }

  // --- pack: big things sorted by model, ground cover by model and culling cell
  big.sort((a, b) => a[12] - b[12]);
  const nb = big.length, bigData = new Float32Array(nb * 12), mStart = new Uint32Array(MODELS.length + 1);
  for (let i = 0; i < nb; i++) { for (let j = 0; j < 12; j++) bigData[i * 12 + j] = big[i][j]; mStart[big[i][12] + 1]++; }
  for (let m = 0; m < MODELS.length; m++) mStart[m + 1] += mStart[m];
  const groups = [];
  for (let m = 0; m < MODELS.length; m++) {
    let n = 0; const start = new Uint32Array(nCells + 1), L = small[m];
    for (let c = 0; c < nCells; c++) { start[c] = n; n += L[c].length / 12; }
    start[nCells] = n; if (!n) continue;
    const data = new Float32Array(n * 12); let k = 0, far = 0;
    for (let c = 0; c < nCells; c++) { const a = L[c]; for (let i = 0; i < a.length; i++) data[k++] = a[i]; for (let i = 10; i < a.length; i += 12) far = max(far, a[i]); }
    groups.push({ m, n, start, data, far });
  }
  // collision grid: 4 m cells
  const CG = 120, cs = new Uint32Array(CG * CG + 1), nc = coll.length / 3, cOf = (x, z) => clamp(floor((x + HW) / 4), 0, CG - 1) + CG * clamp(floor((z + HW) / 4), 0, CG - 1);
  for (let i = 0; i < nc; i++) cs[cOf(coll[i * 3], coll[i * 3 + 1]) + 1]++;
  for (let c = 0; c < CG * CG; c++) cs[c + 1] += cs[c];
  const cl = new Float32Array(nc * 3), fill = cs.slice();
  for (let i = 0; i < nc; i++) { const o = fill[cOf(coll[i * 3], coll[i * 3 + 1])]++ * 3; cl[o] = coll[i * 3]; cl[o + 1] = coll[i * 3 + 1]; cl[o + 2] = coll[i * 3 + 2]; }
  return { M, bigData, mStart, nb, groups, gm, cover, cs, cl };
}
