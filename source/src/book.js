// ============================================================================
// the yardage book: a map of every hole with its distances, and a closer look at each green
// ============================================================================
// When the page loads, the lie of the land of all nine holes is worked out on a coarse grid (genTerrain(1)), so any
// hole can be looked up before it has been built. A page is drawn the way a yardage book shows it: the hole runs up
// the page from the tee, with what lies to your right on the right. The green has a drawing of its own, with lines
// of equal height and arrows that point the way a ball would run.
const BOOK = [];
const bkEl = { tabs: $('bt'), page: $('bp'), hole: $('bkh'), green: $('bkg'), info: $('bi'), over: $('bo') };
let bookOpen = false, bookN = -1;                                  // the hole shown; -1 = the whole course
const bkCache = new Map();
// ground height of hole K's coarse grid at (x, z)
const bkH = (K, x, z) => {
  let fx = (x + HW) / K.gs, fz = (z + HW) / K.gs; const m = K.N - 1.001;
  fx = fx < 0 ? 0 : fx > m ? m : fx; fz = fz < 0 ? 0 : fz > m ? m : fz;
  const ix = fx | 0, iz = fz | 0, u = fx - ix, v = fz - iz, i = ix + K.N * iz, a = K.MH[i], b = K.MH[i + 1], c = K.MH[i + K.N];
  return a + (b - a) * u + (c - a) * v + (a - b - c + K.MH[i + K.N + 1]) * u * v;
};
function bookBuild() {
  BOOK.length = 0; bkCache.clear();
  bkEl.over.querySelectorAll('div').forEach((d, i) => { d.querySelector('b').textContent = `${i + 1} · ${HOLES[i].name}`; d.querySelector('span').textContent = `Par ${HOLES[i].par}`; d.querySelector('canvas').dataset.w = ''; });
  for (let n = 0; n < HOLES.length; n++) {
    setHole(n);
    const L = genTerrain(1), N = L.N, K = { MH: L.MH, N, gs: L.gs, ty: new Uint8Array(N * N), haz: [], strm: HO.streams.length ? L.strmA : null, inl: HO.land > 0, houses: L.houses, ruins: HO.ruins || [] }, gap = HO.trees.gap || (HO.land ? 31 : 26);
    // what covers the ground: 0 rough, 1 sand, 2 marsh, 3 woods (where the planting rule would put trees)
    for (let j = 0, o = 0; j < N; j++) for (let k = 0; k < N; k++, o++) {
      const x = k * K.gs - HW, z = j * K.gs - HW, h = K.MH[o]; if (h < 0) continue;
      const zo = L.nat(x, z, h); let t = L.NAT[0] > 0.5 ? 1 : L.NAT[1] > 0.5 ? 2 : 0;
      if (!t && h > 0.95 && zo.dO > 70 && lagQ(x, z) > 1.25) {
        let pl = min(-sdGreen(x, z) - 13, -sdMown(x, z) - 6); for (let i = 1; i < AP.length; i++) pl = min(pl, sdSeg(x, z, AP[i - 1][0], AP[i - 1][1], AP[i][0], AP[i][1]) - gap);
        if (K.inl) { if (pl > 0 && !(HO.trees.top && h > HO.trees.top - 4) && 0.62 * HO.trees.k * (0.2 + 0.8 * sstep(0.32, 0.48, fbm2(x * 0.011 + 4, z * 0.011, 3, 20))) > 0.4) t = 3; K.ty[o] = t; continue; }
        const f = max(sstep(0.45, 0.62, fbm2(x * 0.014, z * 0.014, 3, 20)), sstep(105, 135, abs(x)), sstep(0.25, 0.6, zo.im) * sstep(1, 0.75, zo.im) * 0.9, HO.trees.k > 2 ? 0.8 : 0);
        if (pl > 0 && f * 0.42 * HO.trees.k > 0.17) t = 3;
      }
      K.ty[o] = t;
    }
    // water across the line of play: where it starts and where it ends, in metres from the tee
    const tot = APL[APL.length - 1]; let wet = -1;
    for (let s = 0; s <= tot; s++) { alongAt(s); const w = bkH(K, P2[0], P2[1]) < -0.02 || (K.strm && K.strm(P2[0], P2[1]) > 0); if (w && wet < 0) wet = s; if (!w && wet >= 0) { if (s - wet > 2) K.haz.push([wet, s]); wet = -1; } }
    // the green: the way in, how far its front and back are from its middle, and how wide it is
    const a = AP[AP.length - 2], l = hypot(GRN[0] - a[0], GRN[1] - a[1]), ax = (GRN[0] - a[0]) / l, az = (GRN[1] - a[1]) / l;
    const edge = (ex, ez) => { let t = 0; while (t < 40 && sdGreen(GRN[0] + ex * t, GRN[1] + ez * t) > 0) t += 0.25; return t; };
    K.ax = ax; K.az = az; K.gf = edge(-ax, -az); K.gb = edge(ax, az); K.gw = edge(-az, ax) + edge(az, -ax);
    BOOK.push(K);
  }
}
// runs f with hole n as the hole in hand, then puts the hole being played back (bkCur, meanwhile)
let bkCur = 0;
function withHole(n, f) { const cur = bkCur = HN; if (n !== cur) setHole(n); try { return f(); } finally { if (n !== cur) setHole(cur); } }
// the window of a drawing: up the page is the way the hole runs. u is metres to the right, v metres up the hole
function bookView(w, h, green) {
  const V = { dx: HDX, dz: HDZ, rx: -HDZ, rz: HDX, s: 1, u0: 0, v1: 0, w, h };
  if (green) { const R = HO.green.r * 1.75; V.s = min(w, h) / (2 * R); V.u0 = GRN[0] * V.rx + GRN[1] * V.rz - w / 2 / V.s; V.v1 = GRN[0] * V.dx + GRN[1] * V.dz + h / 2 / V.s; return V; }
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (const p of AP) { const u = p[0] * V.rx + p[1] * V.rz, v = p[0] * V.dx + p[1] * V.dz; u0 = min(u0, u); u1 = max(u1, u); v0 = min(v0, v); v1 = max(v1, v); }
  u0 -= 44; u1 += 44; v0 -= 24; v1 += 36;
  V.s = min(w / (u1 - u0), h / (v1 - v0)); V.u0 = (u0 + u1) / 2 - w / 2 / V.s; V.v1 = (v0 + v1) / 2 + h / 2 / V.s;
  return V;
}
const bkX = (V, x, z) => (x * V.rx + z * V.rz - V.u0) * V.s, bkY = (V, x, z) => (V.v1 - x * V.dx - z * V.dz) * V.s;
// the picture under the lines and numbers: every pixel coloured by what lies there (drawn small, then enlarged)
function bookRaster(n, V, green) {
  const key = n + ':' + V.w + 'x' + V.h + ':' + green; let cv = bkCache.get(key); if (cv) return cv;
  const K = BOOK[n], q = max(1, sqrt(V.w * V.h / (green ? 150000 : 230000))), w = round(V.w / q), h = round(V.h / q), s = V.s / q;
  cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const cx = cv.getContext('2d'), img = cx.createImageData(w, h), D = img.data, g0 = HO.green.h;
  for (let py = 0, o = 0; py < h; py++) for (let px = 0; px < w; px++, o += 4) {
    const u = V.u0 + (px + 0.5) / s, v = V.v1 - (py + 0.5) / s, x = u * V.rx + v * V.dx, z = u * V.rz + v * V.dz, hg = bkH(K, x, z);
    let r, g, b;
    if (hg < -0.02) { const d = min(1, -hg / 3.5); r = 96 - 56 * d; g = 168 - 78 * d; b = 186 - 62 * d; }
    else if (K.strm && K.strm(x, z) > -0.5) { r = 104; g = 174; b = 198; }   // a stream (drawn a little wide, to be seen)
    else {
      // light from the upper left of the page
      const sh = clamp(1 + (bkH(K, x - V.rx * 2 + V.dx * 2, z - V.rz * 2 + V.dz * 2) - bkH(K, x + V.rx * 2 - V.dx * 2, z + V.rz * 2 - V.dz * 2)) * 0.11, 0.72, 1.25);
      const gd = sdGreen(x, z);
      if (sdBunk(x, z) > 0) { r = 244; g = 236; b = 208; }
      else if (gd > 0) {
        // the green: paler where it stands higher, with a line every 10 cm of height
        const gh2 = greenH(x, z), t = clamp((gh2 - g0) / 0.7, -1, 1), ln = green && abs(fract(gh2 * 10 + 0.5) - 0.5) < 0.06 ? 0.82 : 1;
        r = (150 + 34 * t) * ln; g = (206 + 22 * t) * ln; b = (118 + 30 * t) * ln;
      } else if (gd > -1.3) { r = 128; g = 184; b = 98; }
      else if (sdMown(x, z) > 0) { const st = green ? 0 : (floor((u + v) / 7) & 1) * 9 - 4; r = 116 + st; g = 168 + st; b = 86 + st; }
      else {
        const t = K.ty[clamp(round((x + HW) / K.gs), 0, K.N - 1) + K.N * clamp(round((z + HW) / K.gs), 0, K.N - 1)];
        if (t === 1) { r = 224; g = 206; b = 164; } else if (t === 2) { r = 132; g = 140; b = 86; }
        else if (t === 3) { const dot = ihash(floor(x / 3.2), 7, floor(z / 3.2)) > 0.45; r = dot ? 52 : 84; g = dot ? 86 : 116; b = dot ? 52 : 66; }
        else { r = 98; g = 130; b = 72; }
        r *= sh; g *= sh; b *= sh;
        // (inland: a contour line every 5 metres of height)
        if (K.inl && !green && floor(hg / 5) !== floor(bkH(K, x + 1.7, z + 1.7) / 5)) { r *= 0.8; g *= 0.8; b *= 0.8; }
      }
    }
    D[o] = r; D[o + 1] = g; D[o + 2] = b; D[o + 3] = 255;
  }
  cx.putImageData(img, 0, 0); bkCache.set(key, cv);
  return cv;
}
const yd = (m) => round(m * YD);
// draws hole n into canvas `cv`: the hole itself, or (green) its putting surface. `small` leaves the numbers out
function bookDraw(cv, n, green, small) {
  withHole(n, () => {
    const K = BOOK[n], dpr = min(devicePixelRatio || 1, 2), w = cv.width = max(2, round(cv.clientWidth * dpr)), h = cv.height = max(2, round(cv.clientHeight * dpr));
    const V = bookView(w, h, green), c = cv.getContext('2d'), X = (x, z) => bkX(V, x, z), Y = (x, z) => bkY(V, x, z), fs = max(10 * dpr, w * (green ? 0.042 : 0.036));
    c.imageSmoothingQuality = 'high'; c.drawImage(bookRaster(n, V, green), 0, 0, w, h);
    c.lineCap = 'round'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${fs}px system-ui, sans-serif`;
    // a number on a dark plate
    const tag = (t, x, y, col = '#fff8e8') => { const tw = c.measureText(t).width + fs * 0.6; x = clamp(x, tw / 2 + 2, w - tw / 2 - 2); y = clamp(y, fs * 0.8, h - fs * 0.8); c.fillStyle = 'rgba(6,19,26,.78)'; c.beginPath(); c.roundRect(x - tw / 2, y - fs * 0.68, tw, fs * 1.36, fs * 0.3); c.fill(); c.fillStyle = col; c.fillText(t, x, y + fs * 0.04); };
    // houses, where there are any: each a small dark roof
    if (!green && K.houses) { c.fillStyle = 'rgba(86,66,58,.92)'; for (const s of K.houses) { const lx = cos(s[2]), lz = -sin(s[2]); c.save(); c.translate(X(s[0], s[1]), Y(s[0], s[1])); c.rotate(atan2(-(lx * V.dx + lz * V.dz), lx * V.rx + lz * V.rz)); c.fillRect(-V.s * 6, -V.s * 4, V.s * 12, V.s * 8); c.restore(); } }
    // old tombs and walls: the colour of their stone, a tomb with its dome
    if (!green && K.ruins.length) for (const s of K.ruins) { const r = V.s * [5, 2.6, 1][s[2]] * (s[4] || 1), lx = cos(s[3]), lz = -sin(s[3]); c.save(); c.translate(X(s[0], s[1]), Y(s[0], s[1])); c.rotate(atan2(-(lx * V.dx + lz * V.dz), lx * V.rx + lz * V.rz));
      c.fillStyle = 'rgba(128,62,44,.95)'; if (s[2] === 2) c.fillRect(-V.s * 5.6, -V.s * 0.9, V.s * 11.2, V.s * 1.8); else { c.fillRect(-r, -r, 2 * r, 2 * r); c.fillStyle = 'rgba(214,206,190,.95)'; c.beginPath(); c.arc(0, 0, r * 0.68, 0, TAU); c.fill(); } c.restore(); }
    const mine = n === bkCur && started && !holed, bx = mine ? B[0] : TEE[0], bz = mine ? B[2] : TEE[1], tot = APL[APL.length - 1], s0 = mine ? alongOf(bx, bz) : 0;
    if (green) {
      // arrows down the slope, longer where it is steeper
      c.strokeStyle = 'rgba(20,50,24,.75)'; c.fillStyle = 'rgba(20,50,24,.75)'; c.lineWidth = max(1, V.s * 0.09);
      for (let v = -18; v <= 18; v += 3) for (let u = -18; u <= 18; u += 3) {
        const x = GRN[0] + u * V.rx + v * V.dx, z = GRN[1] + u * V.rz + v * V.dz; if (sdGreen(x, z) < 1.2) continue;
        const gx = (greenH(x + 0.5, z) - greenH(x - 0.5, z)), gz = (greenH(x, z + 0.5) - greenH(x, z - 0.5)), sl = hypot(gx, gz); if (sl < 0.006) continue;
        const L = min(0.5 + sl * 34, 2.3), ex = x - gx / sl * L, ez = z - gz / sl * L, ax2 = X(x, z), ay = Y(x, z), bx2 = X(ex, ez), by = Y(ex, ez), an = atan2(by - ay, bx2 - ax2), hd = V.s * 0.55;
        c.beginPath(); c.moveTo(ax2, ay); c.lineTo(bx2, by); c.stroke();
        c.beginPath(); c.moveTo(bx2, by); c.lineTo(bx2 - cos(an - 0.5) * hd, by - sin(an - 0.5) * hd); c.lineTo(bx2 - cos(an + 0.5) * hd, by - sin(an + 0.5) * hd); c.fill();
      }
    } else {
      // the line of play, and rings every 50 yards from where you stand
      c.setLineDash([fs * 0.5, fs * 0.5]); c.strokeStyle = 'rgba(255,248,232,.75)'; c.lineWidth = max(1, dpr * 1.2);
      c.beginPath(); AP.forEach((p, i) => (i ? c.lineTo(X(p[0], p[1]), Y(p[0], p[1])) : c.moveTo(X(p[0], p[1]), Y(p[0], p[1])))); c.stroke(); c.setLineDash([]);
      if (!small) {
        const pd = hypot(PIN[0] - bx, PIN[1] - bz), ta = atan2(Y(PIN[0], PIN[1]) - Y(bx, bz), X(PIN[0], PIN[1]) - X(bx, bz));
        c.strokeStyle = 'rgba(255,248,232,.42)';
        for (let r = 50; r / YD < pd - 12; r += 50) { const R = r / YD * V.s; c.beginPath(); c.arc(X(bx, bz), Y(bx, bz), R, ta - 0.9, ta + 0.9); c.stroke(); tag(r + '', X(bx, bz) + cos(ta + 0.62) * R, Y(bx, bz) + sin(ta + 0.62) * R, '#ffc978'); }
        // water on the line: where it starts and how far to clear it
        for (const z of K.haz) if (z[1] > s0 + 3) { alongAt((max(z[0], s0) + z[1]) / 2); tag((z[0] > s0 ? yd(z[0] - s0) + ' · ' : '') + yd(z[1] - s0), X(P2[0], P2[1]), Y(P2[0], P2[1]), '#9fd6e6'); }
        // bunkers: how far along the hole each one is
        for (const b of HO.bunk) { const s = alongOf(b[0], b[1]); if (s > s0 + 8 && hypot(b[0] - GRN[0], b[1] - GRN[1]) > HO.green.r + 9) tag(yd(s - s0) + '', X(b[0], b[1]), Y(b[0], b[1]) - fs * 1.1, '#f4ecd0'); }
        // the green: front, middle and back
        const gd = (t) => (mine ? hypot(GRN[0] + K.ax * t - bx, GRN[1] + K.az * t - bz) : tot + t);
        tag(yd(gd(-K.gf)) + ' · ' + yd(gd(0)) + ' · ' + yd(gd(K.gb)), X(GRN[0], GRN[1]), Y(GRN[0] + K.ax * (K.gb + 13), GRN[1] + K.az * (K.gb + 13)));
        // the wind, drawn the way it blows across the page
        const wu = HO.wind[0] * V.rx + HO.wind[1] * V.rz, wv = HO.wind[0] * V.dx + HO.wind[1] * V.dz, wa = atan2(-wv, wu), wx = w - fs * 3, wy = fs * 2.6, wl = fs * 1.15;
        c.fillStyle = 'rgba(6,19,26,.78)'; c.beginPath(); c.arc(wx, wy, fs * 2.1, 0, TAU); c.fill();
        c.strokeStyle = c.fillStyle = '#ffc978'; c.lineWidth = dpr * 2; c.beginPath(); c.moveTo(wx - cos(wa) * wl, wy - sin(wa) * wl); c.lineTo(wx + cos(wa) * wl, wy + sin(wa) * wl); c.stroke();
        c.beginPath(); c.moveTo(wx + cos(wa) * wl * 1.25, wy + sin(wa) * wl * 1.25); c.lineTo(wx + cos(wa + 2.5) * wl * 0.7, wy + sin(wa + 2.5) * wl * 0.7); c.lineTo(wx + cos(wa - 2.5) * wl * 0.7, wy + sin(wa - 2.5) * wl * 0.7); c.fill();
        tag('Wind ' + round(HO.wind[2] * 2.237) + ' mph', wx, wy + fs * 3, '#ffc978');
      }
      // the tee
      c.fillStyle = '#2a4cc8'; c.strokeStyle = '#fff8e8'; c.lineWidth = dpr; c.beginPath(); c.arc(X(TEE[0], TEE[1]), Y(TEE[0], TEE[1]), max(3 * dpr, V.s * 1.6), 0, TAU); c.fill(); c.stroke();
    }
    // the pin: a flag; and your ball
    { const px = X(PIN[0], PIN[1]), py = Y(PIN[0], PIN[1]), k = green ? fs * 1.5 : max(fs * 0.9, 7 * dpr);
      c.strokeStyle = '#fff8e8'; c.lineWidth = max(1.5, k * 0.1); c.beginPath(); c.moveTo(px, py); c.lineTo(px, py - k); c.stroke();
      c.fillStyle = '#d8281e'; c.beginPath(); c.moveTo(px, py - k); c.lineTo(px + k * 0.62, py - k * 0.76); c.lineTo(px, py - k * 0.52); c.fill();
      c.fillStyle = '#10191c'; c.beginPath(); c.arc(px, py, max(1.5, k * 0.09), 0, TAU); c.fill(); }
    if (mine && !small) { const x = X(bx, bz), y = Y(bx, bz); if (x > 0 && y > 0 && x < w && y < h) { c.fillStyle = '#fff'; c.strokeStyle = '#10191c'; c.lineWidth = dpr * 1.5; c.beginPath(); c.arc(x, y, max(3.2 * dpr, V.s * (green ? 0.35 : 1.2)), 0, TAU); c.fill(); c.stroke(); } }
    if (green && !small) tag(`${yd(K.gf + K.gb)} yd deep · ${yd(K.gw)} yd wide`, w / 2, h - fs * 1.1);
  });
}

// ---------------------------------------------------------------- the book on screen
function bookShow(n) {
  bookN = n; body.classList.toggle('bkc', n < 0);
  bkEl.tabs.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === n + 1));
  if (n < 0) { bkEl.over.querySelectorAll('canvas').forEach((cv, i) => { if (cv.dataset.w !== cv.clientWidth + 'x' + cv.clientHeight) { cv.dataset.w = cv.clientWidth + 'x' + cv.clientHeight; bookDraw(cv, i, false, true); } }); return; }
  // sizes: the hole takes the height of the page, the green what is left beside it
  const ph = bkEl.page.clientHeight, pw = bkEl.page.clientWidth;
  const hw = min(ph * 0.6, pw * 0.42), gs = max(90, min(pw - hw - 24, ph * 0.58));
  bkEl.hole.style.cssText = `width:${hw}px;height:${ph}px`; bkEl.green.style.cssText = `width:${gs}px;height:${gs}px`;
  bookDraw(bkEl.hole, n, false, false); bookDraw(bkEl.green, n, true, false);
  withHole(n, () => {
    const K = BOOK[n], mine = n === bkCur && started && !holed, tot = APL[APL.length - 1], t = [];
    t.push(`Hole ${n + 1} · ${HO.name}`, `Par ${PAR} · ${PAR > 3 ? yd(tot) : yd(hypot(PIN[0] - TEE[0], PIN[1] - TEE[1]))} yards`);
    t.push(mine ? `Numbers are yards from your ball${strokes ? ' (' + LIES[surfAt(B[0], B[2])].toLowerCase() + ', ' + yd(hypot(PIN[0] - B[0], PIN[1] - B[2])) + ' to the pin)' : ' on the tee'}` : 'Numbers are yards from the tee');
    t.push('Rings every 50 · water: reach · carry · green: front · middle · back');
    t.push(`Pin ${yd(K.gf + (PIN[0] - GRN[0]) * K.ax + (PIN[1] - GRN[1]) * K.az)} on from the front · the green's lines are 4 in of height apart, arrows run downhill`);
    t.push(BEST.h[n] ? `Your best here: ${BEST.h[n]}` + (BEST.r ? ` · your best round: ${BEST.r}` : '') : 'Not played yet');
    bkEl.info.textContent = ''; t.forEach((s, i) => { const p = document.createElement(i < 2 ? 'b' : 'span'); p.textContent = s; bkEl.info.append(p); });
  });
}
function bookOpenAt(n) {
  if (loading || gMode === 2) return;
  bookOpen = true; release(); document.exitPointerLock?.(); body.classList.add('bk');
  bookShow(n === undefined ? HN : n);
}
function bookClose() { bookOpen = false; body.classList.remove('bk', 'bkc'); }
{
  // tabs: the course, each hole, and the way out; the course page: nine small holes side by side
  const mk = (t, f) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; bkEl.tabs.append(b); return b; };
  mk('Course', () => bookShow(-1)); HOLES.forEach((h, i) => mk(i + 1, () => bookShow(i))); mk('Close', bookClose).id = 'bx';
  HOLES.forEach((h, i) => {
    const d = document.createElement('div'), cv = document.createElement('canvas'), p = document.createElement('p'), a = document.createElement('b'), s = document.createElement('span');
    a.textContent = `${i + 1} · ${h.name}`; s.textContent = `Par ${h.par}`; p.append(a, s); d.append(cv, p); d.onclick = () => bookShow(i); bkEl.over.append(d);
  });
  addEventListener('resize', () => { bkCache.clear(); if (bookOpen) bookShow(bookN); });
}
