// ============================================================================
// the animals: spotted deer in small herds, and peacocks
// ============================================================================
// An animal is an instance like a tree, but its record is written again every frame: where it stands, the way it
// faces, and (in the number the vertex shader reads as "legs and neck") its stride and how low its head is.
// Deer graze, look up, wander a little way and graze again; when you or a moving ball come close, the whole herd
// bolts and settles somewhere else. Peacocks stroll and stop, and step aside if you walk up to them. One with its
// fan up stays where it is and turns slowly to show it.
function makeBeasts() {
  const A = [], P = new Float64Array(2), rnd2 = (a, b) => a + Math.random() * (b - a);
  // what each kind does: [walking speed, running speed, length of a walking stride, of a running one, how far it roams
  // from home, how near you may come, how near a moving ball may come, how far it runs]
  const K = [[0.85, 6.4, 1.05, 2.5, 8, 13, 9, 34], [0.5, 2.6, 0.42, 0.8, 7, 4.5, 4, 10]];
  // may an animal stand at (x, z): dry ground on the map, off the green, the tee and the sand (and deer keep to the rough)
  const ok = (x, z, deer) => abs(x) < 220 && abs(z) < 220 && gh(x, z) > 0.5 && strm(x, z) < -0.6 && sdGreen(x, z) < -3 && sdBunk(x, z) < -1.5 && sdTee(x, z) < -3 && (!deer || sdMown(x, z) < -1.5);
  let time = 0;
  const write = (a) => {
    const o = a.i * 12;
    BD[o] = a.x; BD[o + 1] = gh(a.x, a.z); BD[o + 2] = a.z; BD[o + 4] = 0; BD[o + 5] = sin(a.yaw / 2); BD[o + 6] = 0; BD[o + 7] = cos(a.yaw / 2);
    BD[o + 10] = -(1 + a.ph + 2 * round(a.amp * 7) + 16 * round(a.head * 31));
  };
  // sets an animal off towards (tx, tz), walking (1) or running (2)
  const send = (a, tx, tz, st) => { a.tx = tx; a.tz = tz; a.st = st; a.t = 30; };
  // somewhere to run to: about `d` metres along (dx, dz), turning aside until the place will do. False if nowhere will
  const flee = (a, dx, dz, d) => {
    const b = atan2(dx, dz);
    for (const t of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3]) { const an = b + t + rnd2(-0.2, 0.2), r = d * rnd2(0.85, 1.2), x = a.x + sin(an) * r, z = a.z + cos(an) * r; if (ok(x, z, a.k === 0)) { send(a, x, z, 2); a.hx = x; a.hz = z; return true; } }
    return false;
  };
  return {
    get n() { return A.length; }, A,
    // finds the animals among the hole's instances (by the name their models were baked under)
    reset() {
      A.length = 0; time = 0;
      for (let m = 0; m < MODELS.length; m++) {
        const nm = MODELS[m].name; if (nm !== 'deer' && nm !== 'peacock') continue;
        for (let i = MST[m]; i < MST[m + 1]; i++) {
          const o = i * 12, x = BD[o], z = BD[o + 2], k = nm === 'deer' ? 0 : MODELS[m].kind === 17 ? 2 : 1;
          const a = { i, k, x, z, yaw: 2 * atan2(BD[o + 5], BD[o + 7]), yaw0: 0, hx: x, hz: z, tx: x, tz: z, st: 0, t: rnd2(1, 9), ph: Math.random(), amp: 0, head: 0, graze: k === 0 && Math.random() < 0.7, herd: -1 };
          a.yaw0 = a.yaw;
          // (a deer belongs to the herd of the first deer found within 16 m of it)
          if (k === 0) { for (const b of A) if (b.k === 0 && hypot(b.x - x, b.z - z) < 16) { a.herd = b.herd; break; } if (a.herd < 0) a.herd = i; }
          A.push(a); write(a);
        }
      }
    },
    update(dt) {
      if (!A.length || dt <= 0) return;
      time += dt;
      // what frightens them: you, when you are on foot (or standing over the ball), and a ball that is moving near the ground
      const cx = F[CX], cz = F[CZ], you = F[CY] - gh(cx, cz) < 4.5, bx = B[0], bz = B[2], ball = B[6] !== 0 && B[1] - gh(bx, bz) < 2.5;
      for (const a of A) {
        if (a.k === 2) { a.yaw = a.yaw0 + 0.55 * sin(time * 0.27 + a.i); write(a); continue; }   // fan up: it only turns, slowly, to and fro
        const c = K[a.k], dy = you ? hypot(a.x - cx, a.z - cz) : 1e9, db = ball ? hypot(a.x - bx, a.z - bz) : 1e9;
        if (a.st !== 2 && (dy < c[5] || db < c[6])) {
          // away from whatever it was. A deer takes its herd with it, each one running its own line the same way
          const fx = dy < c[5] ? a.x - cx : a.x - bx, fz = dy < c[5] ? a.z - cz : a.z - bz;
          if (a.k === 0) { for (const b of A) if (b.herd === a.herd && b.st !== 2) flee(b, fx, fz, c[7]); } else flee(a, fx, fz, c[7]);
        }
        let sp = 0;
        if (a.st === 0) {
          a.t -= dt;
          if (a.t <= 0) {
            // done standing: more often than not it stays (a deer changes between grazing and looking about), or it moves a little way off
            if (Math.random() < 0.55) { a.t = rnd2(4, 13); a.graze = a.k === 0 && Math.random() < 0.72; }
            else { const an = Math.random() * TAU, r = rnd2(2, c[4]), x = a.hx + sin(an) * r, z = a.hz + cos(an) * r; if (ok(x, z, a.k === 0)) send(a, x, z, 1); else a.t = 2; }
          }
        } else {
          const dx = a.tx - a.x, dz = a.tz - a.z, d = hypot(dx, dz); a.t -= dt;
          if (d < 0.5 || a.t <= 0) { a.st === 2 ? (a.graze = false, a.t = rnd2(4, 8)) : (a.t = rnd2(3, 12), a.graze = a.k === 0 && Math.random() < 0.75); a.st = 0; }
          else {
            sp = c[a.st - 1];
            // turn towards where it is going, then step that way, round any tree in between
            let da = atan2(dx, dz) - a.yaw; da -= round(da / TAU) * TAU; a.yaw += clamp(da, -dt * (a.st === 2 ? 7 : 2.6), dt * (a.st === 2 ? 7 : 2.6));
            const f = max(cos(da), 0.2) * sp * dt; P[0] = a.x + sin(a.yaw) * f; P[1] = a.z + cos(a.yaw) * f; pushOut(P, 0, 1, 0.35);
            if (ok(P[0], P[1], false) || (a.st === 2 && gh(P[0], P[1]) > 0.4)) { a.x = P[0]; a.z = P[1]; } else { a.st = 0; a.t = 1.5; }
            a.ph = (a.ph + sp * dt / c[a.st + 1]) % 1;
          }
        }
        // the stride lengthens and shortens smoothly; so does the neck going down to graze and coming up
        const at = a.st === 2 ? 1 : a.st === 1 ? 0.6 : 0, ht = a.k === 0 && a.st === 0 && a.graze ? 1 : 0;
        a.amp += clamp(at - a.amp, -dt * 3, dt * 3); a.head += clamp(ht - a.head, -dt * (a.st === 2 ? 4 : 1.1), dt * 0.8);
        write(a);
      }
    },
  };
}
