// ============================================================================
// golf: the ball, the clubs, the swing, the camera that watches a shot, and the score
// ============================================================================
// The game is kept light on purpose. You stand behind the ball; where you look is where you aim; three taps make the
// swing. The bar shows how far the club in hand carries; judging the shot is yours. Then walk, or fly, wherever you like.
const BR = 0.02135, YD = 1.09361, GRAV = 9.81, KD = 0.0062;
// clubs: name, launch angle (degrees), ball speed of a full swing (m/s), lift in flight, carry of a full swing (yards,
// measured below), and backspin: how hard the ball checks when it lands (0 runs on, 1 stops dead on a green).
// The putter comes in three lengths of stroke: the far end of the bar is that many feet on a flat green.
const CLUBS = [['Driver', 11, 82, 0.0040, 240, 0.12], ['3 Wood', 12.5, 75, 0.0040, 222, 0.2], ['4 Iron', 14.5, 63, 0.0045, 192, 0.36], ['5 Iron', 15.5, 60.5, 0.0041, 180, 0.42], ['6 Iron', 17, 58, 0.0037, 170, 0.5],
  ['7 Iron', 18.5, 55.5, 0.0031, 157, 0.58], ['8 Iron', 21, 52.5, 0.0025, 145, 0.66], ['9 Iron', 24, 49, 0.0017, 131, 0.75], ['Pitching Wedge', 27, 45.5, 0.0007, 117, 0.85], ['Sand Wedge', 32, 36.5, 0.0003, 90, 0.93],
  ['Lob Wedge', 40, 27.2, 0.0002, 61, 0.95], ['Chip', 22, 20, 0, 29, 0.25], ['Putter', 0, 0, 0, 100, 0], ['Putter', 0, 0, 0, 60, 0], ['Putter', 0, 0, 0, 20, 0]];
const PUTTER = CLUBS.length - 3, CHIP = PUTTER - 1, isPutt = (c) => c >= PUTTER;   // the first of the putters; the chip
// by lie (see LIES): bounce, speed kept along the ground at a bounce, how fast a rolling ball slows (m/s2),
// share of the swing that reaches the ball, and how far a shot can stray (radians)
const L_E = [0.22, 0.38, 0.36, 0.32, 0.05, 0.07, 0.08, 0], L_F = [0.5, 0.7, 0.66, 0.62, 0.2, 0.25, 0.25, 0], L_D = [3.6, 1.45, 1.1, 0.62, 6.5, 5.5, 7.5, 9];
const L_P = [0.88, 1, 1, 1, 0.8, 0.82, 0.62, 1], L_S = [0.022, 0.009, 0.009, 0.004, 0.03, 0.026, 0.045, 0];
let WX = 0, WZ = 0;                       // the breeze on this hole, m/s
// ball: 0-2 position, 3-5 velocity, 6 state (0 at rest, 1 in the air, 2 rolling), 7 lift, 8 time since struck, 9 backspin
const B = new Float64Array(10), SB = new Float64Array(10);
let bounceV = 0;                          // how hard the last bounce was (for its sound)
// moves ball S on by dt. Returns 0, or what happened: 1 a bounce, 2 into the water, 3 into the cup, 4 came to rest
function ballStep(S, dt) {
  S[8] += dt;
  const pd = hypot(S[0] - PIN[0], S[2] - PIN[1]);
  if (S[6] === 1) {
    const rx = S[3] - WX, ry = S[4], rz = S[5] - WZ, sp = sqrt(rx * rx + ry * ry + rz * rz), hs = sqrt(rx * rx + rz * rz);
    let ax = -KD * sp * rx, ay = -GRAV - KD * sp * ry, az = -KD * sp * rz;
    // backspin lifts the ball at right angles to its flight
    if (hs > 0.5) { const kl = S[7] * sp; ax -= kl * rx * ry / hs; ay += kl * hs; az -= kl * rz * ry / hs; }
    S[7] *= 1 - 0.04 * dt;
    S[3] += ax * dt; S[4] += ay * dt; S[5] += az * dt; S[0] += S[3] * dt; S[1] += S[4] * dt; S[2] += S[5] * dt;
    const g = gh(S[0], S[2]);
    if (S[1] > g + BR) return 0;
    if (wetAt(S[0], S[2], g)) { S[6] = 0; return 2; }
    let nx = (gh(S[0] - 0.3, S[2]) - gh(S[0] + 0.3, S[2])) / 0.6, nz = (gh(S[0], S[2] - 0.3) - gh(S[0], S[2] + 0.3)) / 0.6; const nl = sqrt(nx * nx + 1 + nz * nz); nx /= nl; nz /= nl;
    const vn = S[3] * nx + S[4] / nl + S[5] * nz;
    S[1] = g + BR;
    if (vn >= 0) return 0;
    // straight into the cup on the fly
    if (pd < 0.06 && hypot(S[3], S[5]) < 5) { S[6] = 0; return 3; }
    const lie = surfAt(S[0], S[2]), gr = lie === 3 || lie === 2, e = L_E[lie] * (gr ? 0.8 : 1);
    // backspin: on a green it checks the ball hard, on the fairway a little, anywhere else hardly at all
    const ft = L_F[lie] * (1 - S[9] * (gr ? 0.9 : lie === 1 ? 0.4 : 0.25));
    S[3] = (S[3] - vn * nx) * ft - e * vn * nx; S[4] = (S[4] - vn / nl) * ft - e * vn / nl; S[5] = (S[5] - vn * nz) * ft - e * vn * nz;
    S[7] *= 0.35; S[9] *= 0.6; bounceV = -vn;
    // (what spin is left as it settles to a roll takes a last bite out of it)
    if (-e * vn < 0.9) { S[6] = 2; S[4] = 0; if (gr) { S[3] *= 1 - 0.5 * S[9]; S[5] *= 1 - 0.5 * S[9]; } S[9] = 0; }
    return 1;
  }
  if (S[6] === 2) {
    const g = gh(S[0], S[2]);
    if (wetAt(S[0], S[2], g)) { S[6] = 0; return 2; }
    const dx = (gh(S[0] + 0.3, S[2]) - gh(S[0] - 0.3, S[2])) / 0.6, dz = (gh(S[0], S[2] + 0.3) - gh(S[0], S[2] - 0.3)) / 0.6;
    const dec = L_D[surfAt(S[0], S[2])] * softOf(), sp = sqrt(S[3] * S[3] + S[5] * S[5]);   // (a firm course lets the ball run)
    // the slope pulls it downhill; the grass slows it
    let ax = -7 * dx, az = -7 * dz;
    if (sp < dec * dt * 2 && sqrt(ax * ax + az * az) < dec || S[8] > 45) { S[3] = S[4] = S[5] = 0; S[6] = 0; S[1] = g + BR; return 4; }
    if (sp > 1e-5) { ax -= dec * S[3] / sp; az -= dec * S[5] / sp; }
    S[3] += ax * dt; S[5] += az * dt; S[0] += S[3] * dt; S[2] += S[5] * dt; S[1] = gh(S[0], S[2]) + BR;
    // the cup takes a ball that is not going too fast; a fast one lips out
    if (pd < 0.07 && !noCup) { if (sp < 1.9) { S[6] = 0; return 3; } S[3] *= 0.985; S[5] *= 0.985; }
  }
  return 0;
}
// The swing bar measures distance, not effort: half way along it is half the club's carry (over flat ground in
// still air), and for a putter half of its length of stroke on a flat green. PCURVE[club][k] is the share of the club's full
// speed that carries k twentieths of its full carry; the putter's speed goes with the square root of the distance.
const PCURVE = [];
function flatCarry(c, f) {
  const C = CLUBS[c], la = C[1] * PI / 180; let x = 0, y = 0.012, vx = cos(la) * C[2] * f, vy = sin(la) * C[2] * f, L = C[3];
  for (let i = 0; i < 3000 && y >= 0; i++) { const sp = hypot(vx, vy), kl = L * sp, ax = -KD * sp * vx - kl * vy, ay = -GRAV - KD * sp * vy + kl * vx; L *= 1 - 0.04 / 120; vx += ax / 120; vy += ay / 120; x += vx / 120; y += vy / 120; }
  return x;
}
for (let c = 0; c < PUTTER; c++) {
  const full = flatCarry(c, 1), T = new Float32Array(21); CLUBS[c][4] = round(full * YD);
  for (let k = 1; k <= 20; k++) { let lo = 0, hi = 1; for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (flatCarry(c, m) < full * k / 20) lo = m; else hi = m; } T[k] = hi; }
  PCURVE.push(T);
}
const speedOf = (c, p) => { const t = clamp(p, 0, 1) * 20, i = min(t | 0, 19); return mix(PCURVE[c][i], PCURVE[c][i + 1], t - i); };
// sets ball S off from (x, y, z) with club c at `power` (0..1 along the bar) along `yaw`
const SPLASH = 16, ROUGH_SPIN = 0.62;
function launch(S, x, y, z, c, power, yaw, lie, pure = 1) {
  S[0] = x; S[1] = y; S[2] = z; S[8] = 0; S[9] = 0;
  if (isPutt(c)) { const v = sqrt(2 * L_D[3] * softOf() * CLUBS[c][4] * 0.3048 * power); S[3] = sin(yaw) * v; S[4] = 0; S[5] = -cos(yaw) * v; S[6] = 2; S[7] = 0; return; }
  // Backspin comes from a clean strike off a good lie: full off the tee, fairway and fringe, less out of sand,
  // little out of rough, and less again when the strike was off the sweet spot (pure < 1) or only a short swing
  S[9] = CLUBS[c][5] * (lie === 0 || lie === 6 ? ROUGH_SPIN : lie === 4 || lie === 5 ? 0.65 : 1) * pure * (0.6 + 0.4 * power);
  // from sand and marsh the wedges lose least
  const C = CLUBS[c], wed = c >= 8 && c < CHIP, lp = wed ? mix(L_P[lie], 1, 0.6) : L_P[lie], v = C[2] * speedOf(c, power) * lp;
  // Out of a bunker a wedge is played as a splash: the face laid open, the ball coming out high on a cushion of sand.
  // And any club sends it higher still when the ball lies on the upslope of the bunker's face
  let la = C[1];
  if (lie === 4) { const sx = sin(yaw), sz = -cos(yaw), up = atan2(gh(x + sx * 0.6, z + sz * 0.6) - gh(x - sx * 0.6, z - sz * 0.6), 1.2); la = min((wed ? min(la + SPLASH, 52) : la + 4) + clamp(up, 0, 0.6) * 40, 66); }
  la *= PI / 180;
  S[3] = sin(yaw) * cos(la) * v; S[4] = sin(la) * v; S[5] = -cos(yaw) * cos(la) * v; S[6] = 1; S[7] = C[3] * (lie === 0 || lie > 3 ? 0.6 : 1); S[1] += 0.012;
}
// plays a shot through without drawing it; leaves the ball's resting place in SB and returns how far it went
function simShot(c, power, yaw) {
  launch(SB, B[0], B[1], B[2], c, power, yaw, lieNow);
  // (a ball that drops counts as having gone the distance, so the mark is the gentlest swing that gets there)
  simWet = false; simLX = 1e9;
  for (let i = 0; i < 6000; i++) { const e = ballStep(SB, 1 / 120); if (e === 1 && simLX > 1e8) { simLX = SB[0]; simLZ = SB[2]; } if (e === 3) return tgtD + 0.01; if (e === 2) simWet = true; if (e > 1) break; }
  return hypot(SB[0] - B[0], SB[2] - B[2]);
}

// ---------------------------------------------------------------- state
// mode: 0 wandering (the game leaves the camera alone), 1 at the ball, 2 watching a shot, 3 holed out
let gMode = 0, started = false, strokes = 0, club = 5, lieNow = 1, pinD = 0, aimYaw = 0, pRef = 1, holed = false;
// what the shot at hand is played to: the pin, or on a long hole a spot on the fairway (tgtD metres away)
let tgtX = 0, tgtZ = 0, tgtD = 0, simWet = false, noCup = false, simLX = 1e9, simLZ = 0;   // (simLX, simLZ: where a simulated shot first came down)
// the round: strokes taken on each hole (0 = not played yet); kept between visits
// (each course has a round of its own)
let ROUND = [];
const roundKey = () => 'majesticgolfRound' + (CN || '');
// Your bests on this course: the fewest strokes taken on each hole (0 = not played), and the lowest full round.
let BEST = { h: [], r: 0 };
const bestKey = (c = CN) => 'majesticgolfBest' + (c || '');
// the lowest full round on course c, or 0
const bestOf = (c) => { try { return (JSON.parse(localStorage[bestKey(c)] || '0').r | 0) || 0; } catch { return 0; } };
// takes up the round last played on this course (and which pins it has, and your bests there); returns the hole it had reached
function loadRound() {
  ROUND = new Array(HOLES.length).fill(0); let h = 0; PINR = 0; BEST = { h: new Array(HOLES.length).fill(0), r: 0 };
  try { const r = JSON.parse(localStorage[roundKey()] || '0'); if (r && r.s.length === HOLES.length) { ROUND = r.s.map((v) => v | 0); h = r.h | 0; PINR = (r.p | 0) % 3; } } catch {}
  try { const b = JSON.parse(localStorage[bestKey()] || '0'); if (b && b.h.length === HOLES.length) BEST = { h: b.h.map((v) => v | 0), r: b.r | 0 }; } catch {}
  if (ROUND.every((s) => s)) { ROUND.fill(0); h = 0; PINR = (PINR + 1) % 3; }   // a finished round starts over, with the pins moved
  h = clamp(h, 0, HOLES.length - 1); for (let i = 0; i < HOLES.length && ROUND[h]; i++) h = (h + 1) % HOLES.length;   // on to the first hole not yet played
  return h;
}
const saveRound = () => { keep(roundKey(), JSON.stringify({ h: HN, s: ROUND, p: PINR })); keep('majesticgolfCourse', CN); };
// writes your bests into the menu: the lowest round under each course's name, the fewest strokes under each hole's number
function bestShow() {
  document.querySelectorAll('#cp button').forEach((b, i) => { const r = i === CN ? BEST.r : bestOf(i), par = COURSES[i].holes.reduce((a, h) => a + h.par, 0); b.lastChild.textContent = r ? `Best ${r} (${r === par ? 'par' : (r > par ? '+' : '−') + abs(r - par)})` : `Par ${par}`; });
  document.querySelectorAll('#hp button').forEach((b, i) => { b.lastChild.textContent = BEST.h[i] || '·'; b.classList.toggle('under', BEST.h[i] > 0 && BEST.h[i] < HOLES[i].par); });
}
// a fresh card: the round starts again from the first hole, with the pins moved on
function newRound() { ROUND.fill(0); PINR = (PINR + 1) % 3; loadHole(0, 1); }
let arcN = 0, arcDirty = true, arcYaw = 9, restT = 0, shotT = 0, chase = false, hudT = 0, trN = 0, fade = 0, landed = false, penalty = false;
const FROM = new Float64Array(3), SHD = new Float64Array(2);
const ARC = new Float32Array(400 * 3), TRMAX = 1200, TRL = new Float32Array(TRMAX * 3);
// The tracer follows the ball from the club to where it stops: a point for every 40 cm it travels, in the air or
// along the ground, and one exactly where it touches down at each bounce (always = whatever the distance)
function trPut(always) {
  if (trN >= TRMAX) return;
  const a = trN * 3, y = B[1] + (B[6] === 2 ? 0.03 : 0);
  if (!always && trN) { const dx = B[0] - TRL[a - 3], dy = y - TRL[a - 2], dz = B[2] - TRL[a - 1]; if (dx * dx + dy * dy + dz * dz < 0.16) return; }
  TRL[a] = B[0]; TRL[a + 1] = y; TRL[a + 2] = B[2]; trN++;
}
// Shot data, a readout that can be switched on and off (T, or a tap on it): the club last played, how far the ball
// carried before it first came down, and how far it went in all. It counts up while the ball is moving and then
// stays until the next shot. Yards; feet for anything under 30 yards and for every putt.
let shOn = true, shHas = false, shClub = '', shPutt = false, shCarry = -1, shTot = 0;
try { shOn = localStorage.majesticgolfData !== '0'; } catch {}
const shFmt = (m) => (shPutt ? round(m * YD * 3) + ' ft' : round(m * YD) + ' yd');   // (the same units as the club in hand: feet for a putt, yards for the rest)
function shotShow() {
  body.classList.toggle('sd', shOn);
  const sx = $('sxc'); if (!sx) return;
  sx.textContent = shHas ? shClub : 'No shot yet';
  // in the air the carry is still growing; a putt has none
  $('sx1').textContent = !shHas || shPutt ? '–' : shFmt(shCarry < 0 ? shTot : shCarry);
  $('sx2').textContent = shHas ? shFmt(shTot) : '–';
}
function shotToggle() { shOn = !shOn; keep('majesticgolfData', shOn ? 1 : 0); shotShow(); note(shOn ? 'Shot data on' : 'Shot data off'); }
// camera glide: from where it is to a new place and bearing
const GL = new Float64Array(12); let glT = 1, glD = 1;
// things heard: [kind, strength]; kinds 1 struck, 2 putt, 3 bounce on turf, 4 thud in sand, 5 splash, 6 the cup
const SFX = new Float32Array(32); let sfxN = 0;
const sfx = (k, v) => { if (sfxN < 16) { SFX[sfxN * 2] = k; SFX[sfxN * 2 + 1] = v; sfxN++; } };
const hEl = { k: $('hk'), n: $('hn'), cn: $('cn'), cd: $('cd'), pf: $('pf'), pk: $('pk'), ph: $('ph'), pin: $('pin'), pd: $('pd'), bm: $('bm'), wa: $('wa'), wt: $('wt'), sr: $('sr'), sd: $('sd'), sb: $('sb'), st: $('st'), sa: $('sa'), u: $('u') };
const setMode = (m) => { gMode = m; body.dataset.golf = ['roam', 'address', 'flight', 'done'][m]; };

function placeBall(x, z) { B[0] = x; B[2] = z; B[1] = gh(x, z) + BR; B[3] = B[4] = B[5] = 0; B[6] = 0; }
// the pose behind the ball for bearing `yaw`: writes x, y, z into GL[6..8]
function addressPose(yaw) {
  const D = isPutt(club) ? 3.0 : 2.6, x = B[0] - sin(yaw) * D, z = B[2] + cos(yaw) * D;
  GL[6] = x; GL[7] = max(gh(x, z) + 1.15, B[1] + (isPutt(club) ? 1.5 : 1.6)) + (isPutt(club) ? 0 : camUp); GL[8] = z;
}
// How far the camera behind the ball has to rise for the target to show over the ground in front of it: on a tee at
// the top of a cliff, or behind a hump, the green would otherwise be out of sight below the edge
let camUp = 0;
function sightUp() {
  if (isPutt(club)) return 0;
  const yaw = atan2(tgtX - B[0], -(tgtZ - B[2])), sx = sin(yaw), sz = -cos(yaw), cx = B[0] - sx * 2.6, cz = B[2] - sz * 2.6, ty = gh(tgtX, tgtZ) + 0.6, L = tgtD + 2.6;
  for (let up = 0; up < 6; up += 0.4) { const cy = B[1] + 1.6 + up; let ok = true; for (let d = 3; d < min(L, 70); d += 1.5) if (gh(cx + sx * d, cz + sz * d) + 0.2 > cy + (ty - cy) * d / L) { ok = false; break; } if (ok) return up; }
  return 6;
}
function glideTo(x, y, z, yaw, pit, dur) {
  GL[0] = F[CX]; GL[1] = F[CY]; GL[2] = F[CZ]; GL[3] = F[YAW]; GL[4] = F[PIT];
  GL[6] = x; GL[7] = y; GL[8] = z; GL[9] = GL[3] + (yaw - GL[3] - round((yaw - GL[3]) / TAU) * TAU); GL[10] = pit; glT = 0; glD = dur;
}
// The driver is for tee shots: it may be played only while the ball lies on the tee box (the first shot of a hole,
// or one played again from there). Anywhere else the longest club in the bag is the 3 wood.
const onTee = () => sdTee(B[0], B[2]) > -0.3, topClub = () => (onTee() ? 0 : 1);
// the club for the shot at hand: the putter on the green, else the shortest club that reaches the target
function pickClub() {
  // on the green: the shortest length of putter that leaves room to spare
  // (a putt that has to climb needs more of a stroke, a good 12 m of it for every metre up; and from the fringe at
  // the foot of a bank the putter is not the club at all)
  const up = max(gh(PIN[0], PIN[1]) - B[1], 0);
  if (lieNow === 3 || (lieNow === 2 && pinD < 14 && up < 0.5)) { let c = PUTTER; for (let i = PUTTER; i < CLUBS.length; i++) if (CLUBS[i][4] * 0.3048 >= pinD * 1.3 + 0.6 + up * 12) c = i; return c; }
  // elsewhere: the shortest club that reaches, so the swing wanted is most of the bar (the chip only off short grass)
  let c = topClub(); for (let i = c; i < PUTTER; i++) if (CLUBS[i][4] / YD * L_P[lieNow] * 0.93 >= tgtD && (i !== CHIP || lieNow === 1 || lieNow === 2)) c = i;
  return c;
}
// the swing that would stop the ball at the target's distance. The player is not shown it: it is how the caddie
// checks that a spot on the fairway is safe to aim at
function setRef() {
  const yaw = atan2(tgtX - B[0], -(tgtZ - B[2]));
  // a putt is paced to roll a little past the hole, as if the cup were not there: one that dies at the lip turns away
  const need = isPutt(club) ? tgtD + 0.45 : tgtD; noCup = isPutt(club);
  let lo = 0.04, hi = 1;
  if (simShot(club, 1, yaw) < need) lo = 1;
  else for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (simShot(club, m, yaw) < need) lo = m; else hi = m; }
  noCup = false; pRef = lo; arcDirty = true; camUp = sightUp();
}
// In a bunker the club for the distance may not have the loft to clear the face. If the shot would stay in the sand
// the caddie hands over the next more lofted club, as far as the lob wedge
function clubUp() {
  setRef(); if (lieNow !== 4) return;
  const yaw = atan2(tgtX - B[0], -(tgtZ - B[2]));
  while (club < CHIP - 1) { simShot(club, pRef, yaw); if (surfAt(SB[0], SB[2]) !== 4 || hypot(SB[0] - B[0], SB[2] - B[2]) > 12) return; club++; setRef(); }
}
function setClub(c) { if (swPh) return; if (c < topClub()) note('The driver is for tee shots only'); club = clamp(c, topClub(), CLUBS.length - 1); setRef(); hudText(); }
// Sizes up the shot: the pin if it is in reach. If not, the spot a good drive would reach along the line of play,
// brought back until the ball would come to rest there on dry land. Then the club and the swing for it.
function caddie() {
  lieNow = surfAt(B[0], B[2]); pinD = hypot(PIN[0] - B[0], PIN[1] - B[2]);
  const reach = CLUBS[topClub()][4] / YD * L_P[lieNow] * 0.95, s0 = alongOf(B[0], B[2]), tot = APL[APL.length - 1];
  tgtX = PIN[0]; tgtZ = PIN[1]; tgtD = pinD;
  if (pinD <= reach) { club = pickClub(); clubUp(); return; }
  for (let r = reach; r > 50; r -= 16) {
    alongAt(min(s0 + r, tot)); tgtX = P2[0]; tgtZ = P2[1]; tgtD = hypot(tgtX - B[0], tgtZ - B[2]);
    club = pickClub(); clubUp();
    // Safe: the shot as meant comes down and stops well clear of the water, and so do shots a little long and a
    // little to either side of it (one that pitches a yard over, on fairway instead of rough, can run on 15 yards)
    const yaw = atan2(tgtX - B[0], -(tgtZ - B[2])); let ok = gh(tgtX, tgtZ) > 0.5 && wdist(tgtX, tgtZ) > 13;
    for (const v of [[0, 0, 8], [0.015, 0.006, 5], [0.015, -0.006, 5], [-0.015, 0.006, 5], [-0.015, -0.006, 5], [0.03, 0, 5]]) { if (!ok) break; simShot(club, min(pRef + v[0], 1), yaw + v[1]); ok = !simWet && wdist(SB[0], SB[2]) > v[2] && (simLX > 1e8 || wdist(simLX, simLZ) > 6); }
    if (ok) break;
  }
}
// stand behind the ball, facing the shot (gliding there from wherever the camera is)
function toBall(dur = 0.9) {
  if (holed) { showCard(); return; }
  caddie();
  aimYaw = atan2(tgtX - B[0], -(tgtZ - B[2]));
  addressPose(aimYaw);
  glideTo(GL[6], GL[7], GL[8], aimYaw, isPutt(club) ? -0.3 : -0.1 - camUp * 0.03, dur);
  fly = true; onG = false; setMode(1); swingCancel(); hudText();
}
// start the hole again from its tee
function golfReset() {
  strokes = 0; holed = false; penalty = false; trN = 0; fade = 0;
  placeBall(TEE[0], TEE[1]);
  started = true; body.classList.remove('won');
  toBall(1.6);
}
// a hole has just been built: its wind, its name on the display, the ball on its tee
// the wind of the hole in the weather of the day (called again when the weather is changed)
function golfSky(quiet) {
  const w = windOf(); WX = HO.wind[0] * w; WZ = HO.wind[1] * w; hEl.wt.textContent = round(w * 2.237) + ' mph';
  if (!quiet && gMode === 1 && !swPh) { setRef(); hudText(); }
}
function golfHole() {
  golfSky(1);
  const yd = round(hypot(PIN[0] - TEE[0], PIN[1] - TEE[1]) * YD);
  hEl.n.textContent = `Hole ${HN + 1} · Par ${PAR} · ${HO.name}`;
  hEl.u.textContent = `${TH.name} · Hole ${HN + 1} of ${HOLES.length} · ${HO.name} · Par ${PAR} · ${PAR > 3 ? round(APL[APL.length - 1] * YD) : yd} yards`;
  shHas = false; shotShow();
  strokes = 0; holed = false; penalty = false; trN = 0; fade = 0; glT = 1; started = true; swingCancel();
  placeBall(TEE[0], TEE[1]); lieNow = 1; pinD = hypot(PIN[0] - B[0], PIN[1] - B[2]);
  body.classList.remove('won'); setMode(0); hudText();
  document.querySelectorAll('#hp button').forEach((b, i) => b.classList.toggle('on', i === HN));
  document.querySelectorAll('#cp button').forEach((b, i) => b.classList.toggle('on', i === CN));
  saveRound(); bestShow(); skyShow();
}
// leave the ball where it lies and go for a walk (or a flight)
function golfRoam() { if (gMode === 1 || gMode === 3) { swingCancel(); glT = 1; setMode(0); body.classList.remove('won'); F[EYE] = F[CY]; F[VX] = F[VY] = F[VZ] = 0; } }
const golfBusy = () => gMode === 2;

// ---------------------------------------------------------------- the swing: three taps
// Three taps, always. The first starts the marker up the bar: the backswing. The second sets the power where the
// marker stands (half way up is half the club's carry). Nothing sets it for you: at the far end the marker rests for
// a moment, which is the time to tap for a full swing, then runs back still waiting, and if it gets all the way back
// untapped the swing is called off with no stroke played. After the second tap the marker runs down to the line it
// started from, and the third tap, as it crosses, is the strike. On the line the shot flies straight. Early, and the
// face is still open: the ball slides right. Late, and it has closed: the ball turns left. Not at all, and it is a
// weak pull.
// (the marker takes about a second to the top, the lower half of the way slowly enough to pick out a half swing or
// a short putt, and 1.1 seconds to come back down from there)
const SW_UP = 1 / 1.3, SW_DN = 0.9, SW_OVER = -0.14, SWEET = 0.025;
// No two swings have quite the same tempo. Each one draws its own pace for the way up and, separately, for the way
// down: within SW_VAR of the usual from a good lie, and more from a poor one, where a swing is harder to repeat
// (about a fifth either way from rough, a quarter from sand). The pace holds steady through that part of the swing.
const SW_VAR = 0.12;
let swK1 = 1, swK2 = 1;
// The marker climbs faster the nearer it gets to full: 2.7 times as fast at the top of the bar as at the bottom, and
// it hardly rests there, so a full swing has to be caught and is not just there for the taking. The lower half of
// the bar is unhurried, for a half swing or a short putt. The way down to the strike is at one pace.
const SW_ACC = 1.7;
const swUp = (u) => SW_UP * swK1 * (1 + SW_ACC * pow(clamp(u, 0, 1), 4));   // the marker's pace on the way up, at u
let swPh = 0, swU = 0, swP = 0;        // 0 waiting, 1 power still to be set, 2 coming down to the strike; where the marker is; the power set
let swDir = 1, swHold = 0;             // while the power is being set: which way the marker runs, and its rest at the far end
const SW_REST = 0.04;
const barX = (u) => 14 + u * 86 + '%';
const SWT = [['Space to start the swing', 'Space again to set the power', 'Space once more, on the line'], ['Tap Swing to start', 'Tap again to set the power', 'Tap once more, on the line']][mob ? 1 : 0];
function swingShow() { hEl.pk.style.left = barX(swU); hEl.pf.style.transform = `scaleX(${swPh === 2 ? swP : swPh ? max(swU, 0) : 0})`; hEl.ph.textContent = SWT[swPh]; }
function swingCancel() { swPh = 0; swU = 0; swP = 0; swingShow(); }
function swingTap() {
  if (gMode !== 1 || glT < 1) return;
  // the marker has moved on since the last frame was drawn: count that in, so a tap is judged by when it was made
  let lag = (performance.now() - F[LAST]) / 1000; if (!(lag > 0 && lag < 0.05)) lag = 0;
  if (swPh === 0) { const v = SW_VAR + L_S[lieNow] * 4; swPh = 1; swU = 0; swP = 0; swDir = 1; swHold = 0; swK1 = 1 + (Math.random() * 2 - 1) * v; swK2 = 1 + (Math.random() * 2 - 1) * v; }
  else if (swPh === 1) { swP = clamp(swHold > 0 ? 1 : swU + lag * swUp(swU) * swDir, 0.04, 1); swU = swP; swPh = 2; }
  else { strike(swP, swU - lag * SW_DN * swK2); return; }
  swingShow();
}
// the ball is struck with power p (0..1); e is how far from the line the marker was (0 = on it, + early, - late)
function strike(p, e) {
  swPh = 0; swU = 0; hEl.pk.style.left = barX(clamp(e, SW_OVER, 1)); hEl.ph.textContent = '';
  // inside the sweet spot nothing is lost. Outside it the ball starts off line, more so with a long club and from
  // a poor lie, and loses some of its length
  const off = clamp(abs(e) <= SWEET ? 0 : e - sign(e) * SWEET, -0.14, 0.3);
  const k = isPutt(club) ? 0.2 : (0.75 + 0.5 * (1 - min(club, CHIP) / CHIP)) * (1 + L_S[lieNow] * 22);
  const g1 = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5, g2 = (Math.random() + Math.random() - 1) * 0.012;
  p = max(p * (1 - abs(off) * 0.9) * (1 + g2), 0.03);
  FROM[0] = B[0]; FROM[1] = B[1]; FROM[2] = B[2];
  launch(B, B[0], B[1], B[2], club, p, aimYaw + off * k + g1 * L_S[lieNow] * 0.25, lieNow, 1 - min(abs(off) * 5, 0.6));
  strokes++; landed = false; penalty = false; shClub = CLUBS[club][0]; shPutt = isPutt(club); shCarry = -1; shTot = 0; shHas = true;
  SHD[0] = sin(aimYaw); SHD[1] = -cos(aimYaw);
  chase = !isPutt(club) && p * CLUBS[club][4] > 55; shotT = 0; restT = 0; trN = 0; fade = 1; trPut(1);
  sfx(isPutt(club) ? 2 : 1, isPutt(club) ? p * 0.6 : p * min(1, 0.35 + CLUBS[club][4] / 200));
  note(off === 0 ? 'Pure strike' : off > 0 ? (off > 0.08 ? 'Early · sliced right' : 'A touch early · drifting right') : off < -0.08 ? 'Late · pulled left' : 'A touch late · drifting left');
  setMode(2); hudText();
}
const SCORES = ['Albatross', 'Eagle', 'Birdie', 'Par', 'Bogey', 'Double bogey', 'Triple bogey'];
function holeOut() {
  holed = true; B[1] = gh(PIN[0], PIN[1]) - 0.06; B[0] = PIN[0]; B[2] = PIN[1];
  ROUND[HN] = strokes; saveRound();
  // was that a best: on this hole, and (if the card is now full) for the round
  const was = BEST.h[HN], tot = ROUND.every((s) => s) ? ROUND.reduce((a, b) => a + b, 0) : 0, wasR = BEST.r;
  if (!was || strokes < was) BEST.h[HN] = strokes;
  if (tot && (!wasR || tot < wasR)) BEST.r = tot;
  keep(bestKey(), JSON.stringify(BEST)); bestShow();
  bestNote = (was ? (strokes < was ? `A new best on this hole (it was ${was})` : strokes === was ? 'Equal to your best on this hole' : `Your best on this hole is ${was}`) : 'Your first score on this hole')
    + (tot ? ' · ' + (wasR ? (tot < wasR ? `a new best round (it was ${wasR})` : tot === wasR ? 'equal to your best round' : `your best round is ${wasR}`) : 'your first full round') : '');
  showCard();
}
// the card: how the hole went, the round so far, and the way on
let bestNote = '';
const relPar = (d) => (d === 0 ? 'level par' : (d > 0 ? d + ' over' : -d + ' under') + ' par');
function showCard() {
  const d = strokes - PAR;
  hEl.sr.textContent = strokes === 1 ? 'Hole in one!' : d + 3 < SCORES.length ? SCORES[d + 3] : d + ' over par';
  let tot = 0, par = 0, n = 0; hEl.st.textContent = '';
  HOLES.forEach((h, i) => {
    const s = ROUND[i], c = document.createElement('i'), a = document.createElement('b'), b = document.createElement('span');
    if (s) { tot += s; par += h.par; n++; }
    a.textContent = i + 1; b.textContent = s || '·'; c.className = (i === HN ? 'cur ' : '') + (s ? (s < h.par ? 'under' : s > h.par ? 'over' : 'even') : '');
    c.append(a, b); hEl.st.append(c);
  });
  const done = n === HOLES.length;
  hEl.sd.textContent = `${strokes} ${strokes === 1 ? 'stroke' : 'strokes'} on a par ${PAR} · ${done ? 'Round' : 'Through ' + n}: ${tot}, ${relPar(tot - par)}`;
  hEl.sb.textContent = bestNote;
  hEl.sa.textContent = done ? 'New round' : 'Next hole';
  setMode(3); body.classList.add('won'); hudText();
  // the card has buttons: give the mouse back
  document.exitPointerLock?.();
}
// on from the card: the next hole not yet played, or after the last one a new round from the first
function nextHole() {
  if (ROUND.every((s) => s)) { newRound(); return; }
  let n = (HN + 1) % HOLES.length; while (ROUND[n]) n = (n + 1) % HOLES.length;
  loadHole(n, 1);
}
// builds hole n behind the loading bar, then steps onto its tee (play) or leaves you to look around
// With `course`, first changes to that course: its plants and props are grown, its yardage book drawn, and its round
// taken up where it was left (n < 0: at the hole it had reached)
async function loadHole(n, play, course) {
  if (loading) return;
  loading = true; release(); body.className = 'l'; loaded = 0;
  if (course !== undefined && course !== CN) {
    await say(`Travelling to ${COURSES[course].name}…`, 0.15, 900);
    setCourse(course); const h = loadRound(); if (n < 0) n = h;
    packModels(); bookBuild();
  }
  await buildHole(max(n, 0));
  goPose(0); F[EXA] = 1; tick(0); render(); await Q.onSubmittedWorkDone();
  loading = false; ui(false);
  if (play) { golfReset(); bGo.textContent = 'Resume'; } else { fly = false; onG = true; }
  note(`Hole ${HN + 1} · ${HO.name} · Par ${PAR}`);
}

// ---------------------------------------------------------------- per frame
// moves the camera while the game has it; false when the visitor is walking or flying freely
function golfCam(dt, dyw, dpt) {
  if (gMode === 0) return false;
  if (glT < 1) {
    // gliding to a new stance
    glT = min(1, glT + dt / glD); const k = glT * glT * (3 - 2 * glT), k2 = sin(PI * glT) * min(6, hypot(GL[6] - GL[0], GL[8] - GL[2]) * 0.06);
    F[CX] = mix(GL[0], GL[6], k); F[CY] = mix(GL[1], GL[7], k) + k2; F[CZ] = mix(GL[2], GL[8], k); F[YAW] = mix(GL[3], GL[9], k); F[PIT] = mix(GL[4], GL[10], k);
  } else if (gMode === 1) {
    // at the ball: turning the view turns the aim (until the swing has begun)
    if (!swPh) aimYaw += dyw * 0.5; F[YAW] = aimYaw; F[PIT] = clamp(F[PIT] - dpt, -1.0, 0.5);
    addressPose(aimYaw); F[CX] = GL[6]; F[CY] = GL[7]; F[CZ] = GL[8];
  } else if (gMode === 2) {
    // watching the shot: first from where it was struck, then (a full shot) following the ball down
    let tx = B[0], ty = B[1], tz = B[2];
    if (chase && shotT > 0.5) {
      const sp = hypot(B[3], B[5]), back = 6.5 + sp * 0.11, x = B[0] - SHD[0] * back, z = B[2] - SHD[1] * back, k = 1 - exp(-dt * 2.4);
      const y = max(B[1] + 1.4 + sp * 0.03, max(gh(x, z), SEA) + 1.7);
      F[CX] += (x - F[CX]) * k; F[CZ] += (z - F[CZ]) * k; F[CY] += (y - F[CY]) * k;
      const lo = max(gh(F[CX], F[CZ]), SEA) + 1.2; if (F[CY] < lo) F[CY] = lo;
    }
    const dx = tx - F[CX], dy = ty - F[CY], dz = tz - F[CZ], k = 1 - exp(-dt * 9);
    let dw = atan2(dx, -dz) - F[YAW]; dw -= round(dw / TAU) * TAU;
    F[YAW] += dw * k; F[PIT] += (clamp(atan2(dy, sqrt(dx * dx + dz * dz)), -1.2, 1.2) + 0.06 - F[PIT]) * k;
  } else {
    // holed out: a slow turn around the green
    const a = F[TIME] * 0.1, x = PIN[0] + cos(a) * 19, z = PIN[1] + sin(a) * 19, y = gh(PIN[0], PIN[1]) + 4.2;
    const k = 1 - exp(-dt * 1.5);
    F[CX] += (x - F[CX]) * k; F[CY] += (max(y, gh(x, z) + 1.6) - F[CY]) * k; F[CZ] += (z - F[CZ]) * k;
    const dx = PIN[0] - F[CX], dz = PIN[1] - F[CZ]; let dw = atan2(dx, -dz) - F[YAW]; dw -= round(dw / TAU) * TAU;
    F[YAW] += dw * k; F[PIT] += (-0.12 - F[PIT]) * k;
  }
  F[EYE] = F[CY]; F[SPD] = 0; F[VX] = F[VY] = F[VZ] = 0;
  return true;
}
function golfTick(dt) {
  if (!started) return;
  // the swing marker: up to the top (where it turns by itself), then down through the line and a little beyond
  if (swPh && gMode !== 1) swingCancel();
  if (swPh === 1) {
    // up to the far end, a short rest there, and back: the power is whatever the second tap finds
    if (swHold > 0) { if ((swHold -= dt) <= 0) swDir = -1; }
    else { swU += dt * swUp(swU) * swDir; if (swU >= 1) { swU = 1; swHold = SW_REST; } else if (swU <= 0) { swingCancel(); note('No power set · swing called off'); } }
    if (swPh) swingShow();
  }
  else if (swPh === 2) { swU -= dt * SW_DN * swK2; if (swU <= SW_OVER) strike(swP * 0.85, SW_OVER); else swingShow(); }
  if (gMode === 2) {
    shotT += dt;
    if (B[6]) {
      // the ball flies in small steps, so a fast one cannot skip through the ground
      const n = Math.ceil(dt * 240);
      for (let i = 0; i < n && B[6]; i++) {
        const e = ballStep(B, dt / n);
        // (where it first comes down is the carry of the shot)
        if (e && e < 4 && shCarry < 0 && !shPutt) shCarry = hypot(B[0] - FROM[0], B[2] - FROM[2]);
        if (e === 1) { const lie = surfAt(B[0], B[2]); sfx(lie > 3 ? 4 : 3, min(bounceV / 14, 1)); landed = true; }
        else if (e === 2) { sfx(5, 1); penalty = true; shTot = hypot(B[0] - FROM[0], B[2] - FROM[2]); }
        else if (e === 3) { sfx(6, 1); trPut(1); shTot = hypot(PIN[0] - FROM[0], PIN[1] - FROM[2]); holeOut(); shotShow(); return; }
        trPut(e);
      }
    } else {
      // at rest: a moment to take it in, then on to the ball (or back, after a ball in the water)
      restT += dt;
      if (restT > (penalty ? 1.6 : 1.1)) {
        if (penalty) { strokes++; placeBall(FROM[0], FROM[2]); note('In the water · one stroke penalty'); penalty = false; }
        toBall(chase ? 1.1 : 0.8);
      }
    }
  } else if (fade > 0) fade = max(0, fade - dt * 0.6);
  // the aiming line: which way the shot will start, and nothing more. How far it goes, how the wind takes it and
  // how a putt breaks are left to you
  if (gMode === 1 && (arcDirty || abs(aimYaw - arcYaw) > 0.0015)) {
    arcDirty = false; arcYaw = aimYaw; arcN = 0;
    const put = isPutt(club), L = put ? min(pinD * 1.15 + 0.5, 14) : 34, st = put ? 0.25 : 0.5;
    for (let d = st; d < L && arcN < 400; d += st) { const x = B[0] + sin(aimYaw) * d, z = B[2] - cos(aimYaw) * d; ARC[arcN * 3] = x; ARC[arcN * 3 + 1] = max(gh(x, z), SEA) + (put ? 0.035 : 0.07); ARC[arcN * 3 + 2] = z; arcN++; }
  }
  if ((hudT -= dt) < 0) { hudT = 0.1; hudLive(); }
}
// the lines of text on screen
function hudText() {
  hEl.k.textContent = holed ? strokes + (strokes === 1 ? ' stroke' : ' strokes') : gMode === 2 ? 'Stroke ' + strokes : 'Stroke ' + (strokes + 1);
  // the club and how far a full swing carries it; how far the pin is, how much higher or lower, and the lie
  hEl.cn.textContent = CLUBS[club][0] + ' · ' + CLUBS[club][4] + (isPutt(club) ? ' ft' : ' yd');
  const dh = round((gh(PIN[0], PIN[1]) - B[1] + BR) / 0.3048);
  // (in the units of the club in hand, so the two numbers can be set against each other: feet for a putter, yards for the rest)
  hEl.cd.textContent = (isPutt(club) ? (pinD * YD * 3).toFixed(0) + ' ft' : (pinD * YD).toFixed(0) + ' yd') + ' to the pin · ' + (abs(dh) >= 3 && !isPutt(club) ? abs(dh) + ' ft ' + (dh > 0 ? 'uphill' : 'downhill') + ' · ' : '') + (onTee() ? 'Tee' : LIES[lieNow]);
  if (!swPh) hEl.pf.style.transform = 'scaleX(0)';
}
// where the pin and the ball are on screen, and which way the wind blows as seen from here
const SCR = new Float64Array(3);
function project(x, y, z) {
  const m = UB, w = m[3] * x + m[7] * y + m[11] * z + m[15];
  SCR[2] = w; if (w < 0.2) return false;
  SCR[0] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * canvas.clientWidth; SCR[1] = (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * canvas.clientHeight;
  return SCR[0] > -40 && SCR[0] < canvas.clientWidth + 40 && SCR[1] > -40 && SCR[1] < canvas.clientHeight + 40;
}
function hudLive() {
  if (shOn && gMode === 2) { if (B[6]) shTot = hypot(B[0] - FROM[0], B[2] - FROM[2]); shotShow(); }
  const py = gh(PIN[0], PIN[1]) + 2.75, dc = hypot(PIN[0] - F[CX], PIN[1] - F[CZ]), db = hypot(B[0] - F[CX], B[2] - F[CZ]);
  if (!holed && gMode < 2 && dc > 28 && project(PIN[0], py, PIN[1])) { hEl.pin.style.cssText = `display:block;left:${SCR[0].toFixed(1)}px;top:${SCR[1].toFixed(1)}px`; hEl.pd.textContent = ((gMode === 1 ? pinD : dc) * YD).toFixed(0); }
  else hEl.pin.style.display = 'none';
  if (!holed && gMode === 0 && db > 9 && project(B[0], B[1] + 0.5 + db * 0.012, B[2])) hEl.bm.style.cssText = `display:block;left:${SCR[0].toFixed(1)}px;top:${SCR[1].toFixed(1)}px`;
  else hEl.bm.style.display = 'none';
  // the arrow points where the wind is going, up being the way you face
  hEl.wa.style.transform = `rotate(${atan2(WX * cos(F[YAW]) + WZ * sin(F[YAW]), WX * sin(F[YAW]) - WZ * cos(F[YAW]))}rad)`;
}

// ---------------------------------------------------------------- drawing
const BI = new Float32Array(4), ibBall = device.createBuffer({ size: 16, usage: BU.VERTEX | BU.COPY_DST });
const LMAX = 9000, LV7 = new Float32Array(LMAX * 7), vbLines = device.createBuffer({ size: LV7.byteLength, usage: BU.VERTEX | BU.COPY_DST });
let lN = 0;
// a ribbon from a to b that faces the eye, w wide: brightness, alpha at both ends, dash coordinate at both ends
function seg(ax, ay, az, bx, by, bz, w, br, a0, a1, d0, d1) {
  if (lN + 6 > LMAX) return;
  const mx = F[CX] - (ax + bx) / 2, my = F[CY] - (ay + by) / 2, mz = F[CZ] - (az + bz) / 2, dx = bx - ax, dy = by - ay, dz = bz - az;
  let sx = dy * mz - dz * my, sy = dz * mx - dx * mz, sz = dx * my - dy * mx; const l = sqrt(sx * sx + sy * sy + sz * sz) || 1, k = w * sqrt(mx * mx + my * my + mz * mz) / l;
  sx *= k; sy *= k; sz *= k;
  const V = LV7; let o = lN * 7;
  const put = (x, y, z, a, d) => { V[o] = x; V[o + 1] = y; V[o + 2] = z; V[o + 3] = br; V[o + 4] = a; V[o + 5] = d; V[o + 6] = 0; o += 7; };
  put(ax - sx, ay - sy, az - sz, a0, d0); put(ax + sx, ay + sy, az + sz, a0, d0); put(bx + sx, by + sy, bz + sz, a1, d1);
  put(ax - sx, ay - sy, az - sz, a0, d0); put(bx + sx, by + sy, bz + sz, a1, d1); put(bx - sx, by - sy, bz - sz, a1, d1);
  lN += 6;
}
// called before each frame is drawn: the ball for the shaders, and this frame's lines
function golfUniforms(m) {
  m[72] = B[0]; m[73] = started ? B[1] : -100; m[74] = B[2]; m[75] = BR;
  BI[0] = B[0]; BI[1] = started ? B[1] : -100; BI[2] = B[2]; BI[3] = BR; Q.writeBuffer(ibBall, 0, BI);
  lN = 0;
  if (!started) return;
  if (gMode === 1 && glT >= 1 && arcN > 1) {
    // the aiming line, dashed, fading out at its far end
    const put = isPutt(club), W = put ? 0.0011 : 0.0015; let len = 0;
    for (let i = 0; i < arcN - 1; i++) {
      const a = i * 3, l = hypot(ARC[a + 3] - ARC[a], ARC[a + 4] - ARC[a + 1], ARC[a + 5] - ARC[a + 2]), al = (put ? 0.75 : 0.7) * min(1, (i + 1) / 3) * (put ? 1 : min(1, (arcN - 1 - i) / 14));
      seg(ARC[a], ARC[a + 1], ARC[a + 2], ARC[a + 3], ARC[a + 4], ARC[a + 5], W, 1.6, al, al, len / (put ? 0.5 : 1.6), (len + l) / (put ? 0.5 : 1.6)); len += l;
    }
  }
  if (trN > 1 && fade > 0) {
    // the tracer: bright at the ball, fading back along its flight, its bounces and its roll
    for (let i = 0; i < trN - 1; i++) { const a = i * 3, u0 = i / trN, u1 = (i + 1) / trN; seg(TRL[a], TRL[a + 1], TRL[a + 2], TRL[a + 3], TRL[a + 4], TRL[a + 5], 0.0012, 2.2, fade * u0 * u0 * 0.8, fade * u1 * u1 * 0.8, -1, -1); }
    if (B[6]) { const a = (trN - 1) * 3; seg(TRL[a], TRL[a + 1], TRL[a + 2], B[0], B[1], B[2], 0.0012, 2.2, fade * 0.8, fade * 0.8, -1, -1); }
  }
  if (lN) Q.writeBuffer(vbLines, 0, LV7, 0, lN * 7);
}
// pass 0: the ball, with the solid things; pass 1: the lines, over the water
function golfDraw(r, pass) {
  if (!started) return;
  if (!pass) { if (!holed) { r.setPipeline(pBall); r.setVertexBuffer(0, ibBall); r.draw(4, 1); } }
  else if (lN) { r.setPipeline(pLine); r.setVertexBuffer(0, vbLines); r.draw(lN); }
}
