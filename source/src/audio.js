// ============================================================================
// audio: a procedural seashore in the evening (no sample files)
// ============================================================================
// A fixed Web Audio graph, built on the first click / key / touch and driven by a 25 Hz timer, not the frame loop.
// Layers: wind, the surf (in step with the waves you see), crickets by the marsh, gulls, footsteps, and the game:
// club on ball, the ball landing, a splash, the rattle of the cup.
let AC, OUT, muted = false, stepN = 0, stepV = 0, stepW = 0, landV = 0;
const VOL = 0.8;
// the frame loop only leaves notes for the timer: a footstep at speed v in water of depth w; a landing
const step = (v, w) => { stepN++; stepV = v; stepW = w; };
const thud = (v) => { landV = v; };
function mkSound(ac) {
  const sr = ac.sampleRate;
  // node of class C with options o, connected to every node / param in `to`; sources start at once
  const N = (C, o, ...to) => { const n = new C(ac, o); for (const d of to) n.connect(d); if (n.start) n.start(); return n; };
  const G = (gain, ...to) => N(GainNode, { gain }, ...to);
  const BQ = (type, frequency, Q, ...to) => N(BiquadFilterNode, { type, frequency, Q }, ...to);
  const lfo = (frequency, depth, to) => N(OscillatorNode, { frequency }, G(depth, to));
  const noise = (secs, f) => { const n = sr * secs | 0, b = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: sr }); f(b.getChannelData(0), n); f(b.getChannelData(1), n); return b; };
  // seamless brown noise loop (the end cross-fades into the start), and plain white noise for rustles
  const nb = noise(11, (d, n) => { for (let i = 0, b = 0; i < n + 4096; i++) { b = (b + 0.02 * (Math.random() * 2 - 1)) / 1.02; if (i < n) d[i] = b * 3.5; else { const k = (i - n) / 4096; d[i - n] = d[i - n] * k + b * 3.5 * (1 - k); } } });
  const nw = noise(3, (d, n) => { for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; });
  // reverb impulse: open air, a short soft tail
  const ir = noise(2.6, (d, n) => { for (let i = 0, b = 0; i < n; i++) { const t = i / sr; b += (Math.random() * 2 - 1 - b) * (0.06 + 0.6 * exp(-t * 3)); d[i] = b * (1 - exp(-t * 60)) * exp(-t * 4.5) * (1 - i / n); } });

  const lim = N(DynamicsCompressorNode, { threshold: -6, knee: 6, ratio: 20, attack: 0.003, release: 0.3 }, ac.destination);
  const out = OUT = G(0, lim), wet = N(ConvolverNode, { buffer: ir }, out);
  const src = (buffer, playbackRate, ...to) => N(AudioBufferSourceNode, { buffer, loop: true, playbackRate }, ...to);
  // wind: a low breath and a hiss in the grass and the fronds that swells with the gusts
  const windLo = G(0.1, out), windHi = G(0.02, out);
  src(nb, 1, BQ('lowpass', 260, 0.6, windLo)); src(nb, 2.2, BQ('bandpass', 1900, 0.4, windHi));
  lfo(0.07, 0.03, windLo.gain); lfo(0.19, 0.008, windHi.gain);
  // surf: the long roar of the sea, and for each wave a wash of hiss as it breaks and runs up the sand.
  // It comes from the side the ocean is on, and follows the same clock as the waves on screen
  const surfPan = N(StereoPannerNode, {}, out), roar = G(0, surfPan), wash = G(0, surfPan);
  src(nb, 0.8, BQ('lowpass', 420, 0.5, roar)); src(nb, 3.4, BQ('bandpass', 2400, 0.35, wash)); src(nb, 0.021, G(0.04, roar.gain));
  // rain: a steady hiss, with a lower patter under it
  const rainG = G(0, out);
  src(nw, 0.8, BQ('highpass', 2600, 0.5, G(0.5, rainG))); src(nb, 3.1, BQ('bandpass', 1100, 0.4, rainG));
  // crickets: one high tone, switched on in short trills
  const crick = G(0, out), cg = G(0, crick);
  N(OscillatorNode, { frequency: 4350 }, cg); N(OscillatorNode, { frequency: 4480 }, G(0.5, cg));
  // pooled voices: tone -> envelope -> pan -> dry + reverb; and filtered noise the same way
  const pool = (n, send, type, to = out) => Array.from({ length: n }, () => { const p = N(StereoPannerNode, {}, to, G(send, wet)), g = G(0, p); return { p, g, o: N(OscillatorNode, { type }, g) }; });
  const tone = pool(8, 0.3, 'sine'), cry = pool(3, 0.5, 'sawtooth', BQ('bandpass', 2100, 1.6, out));
  const burst = Array.from({ length: 14 }, () => { const p = N(StereoPannerNode, {}, out, G(0.15, wet)), g = G(0, p), f = BQ('bandpass', 1000, 1, g); src(nw, 0.9 + Math.random() * 0.3, f); return { p, g, f }; });
  // one note: pitch glides f0 -> f1 over dur, level rises to vol in att then dies away
  const play = (vs, t, f0, f1, dur, vol, att, pan) => {
    const v = vs.shift(), f = v.o.frequency, g = v.g.gain; vs.push(v);
    v.p.pan.setValueAtTime(pan, t);
    f.setValueAtTime(f0, t); f.exponentialRampToValueAtTime(f1, t + dur);
    g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.linearRampToValueAtTime(vol, t + att); g.setTargetAtTime(0, t + att, (dur - att) / 4);
  };
  // one puff of noise through a filter
  const puff = (t, type, fr, q, dur, vol, pan) => {
    const v = burst.shift(), g = v.g.gain; burst.push(v);
    v.f.type = type; v.f.frequency.setValueAtTime(fr, t); v.f.Q.setValueAtTime(q, t); v.p.pan.setValueAtTime(pan, t);
    g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.linearRampToValueAtTime(vol, t + 0.006); g.setTargetAtTime(0, t + 0.006, dur / 3.5);
  };
  // where a sound at (x, z) sits between the ears, and how loud: [pan, level]
  const PL = [0, 0];
  const place = (x, z, reach) => {
    const dx = x - F[CX], dz = z - F[CZ], d = sqrt(dx * dx + dz * dz) || 1;
    PL[0] = clamp((dx * cos(F[YAW]) + dz * sin(F[YAW])) / d, -1, 1) * 0.8; PL[1] = 1 / (1 + pow(d / reach, 2));
  };
  let lt = ac.currentTime, tC = lt + 3, tG = lt + 5, tS = lt + 2, tP = lt + 7, done = 0;
  out.gain.setTargetAtTime(VOL, lt, 1);
  return () => {
    const now = ac.currentTime, t = now + 0.04;
    if (now <= lt) return; lt = now;
    const x = F[CX], z = F[CZ], high = clamp((F[CY] - max(gh(x, z), 0) - 6) / 50, 0, 1);
    // (in foul weather the wind is up, and it rains as hard as the course gets it)
    const blow = 1 + 0.8 * FOUL, rainy = FOUL * (TH.rain === undefined ? 1 : TH.rain);
    windLo.gain.setTargetAtTime((0.05 + 0.09 * F[GUST] + 0.1 * high) * blow, t, 0.8); windHi.gain.setTargetAtTime((0.008 + 0.03 * F[GUST] * F[GUST]) * (1 + high) * blow, t, 0.8);
    rainG.gain.setTargetAtTime(0.045 * rainy, t, 1.2);
    // the sea: how far off the beach is, and on which side. Each wave swells, breaks and hisses away
    if (HO.land) {
      // inland there is no sea. The same two sounds make running water: the nearer and the steeper the stream, the louder
      let near = 0, px = 0;
      for (const f of T.falls) { const dx = f[0] - x, dz = f[1] - z, d = hypot(dx, dz, F[CY] - f[3]), k = f[2] / (1 + pow(d / 16, 2)); if (k > near) { near = k; px = clamp((dx * cos(F[YAW]) + dz * sin(F[YAW])) / (d + 1), -1, 1); } }
      surfPan.pan.setTargetAtTime(px * 0.7, t, 0.3);
      roar.gain.setTargetAtTime(min(near, 1.6) * 0.11, t, 0.4); wash.gain.setTargetAtTime(min(near, 1.6) * 0.035, t, 0.4);
    } else {
    const ds = max(T.zs(clamp(x, -215, 215)) - z, 0), near = 0.22 + 0.78 / (1 + pow(ds / 55, 2)), w = sin(F[TIME] * 0.55 + 1.2);
    surfPan.pan.setTargetAtTime(ds > 6 ? clamp(sin(F[YAW]), -1, 1) * 0.6 : 0, t, 0.3);
    roar.gain.setTargetAtTime(near * (0.16 + 0.06 * w), t, 0.4); wash.gain.setTargetAtTime(near * near * 0.05 * pow(max(w, 0), 2.5), t, 0.25);
    }
    // crickets where the marsh is near
    const mar = MARF[fidx(x, z)] > 0.3 || MARF[fidx(x, z - 25)] > 0.3 ? 1 : 0.3;
    crick.gain.setTargetAtTime(0.009 * mar * (1 - high) * TH.crickets * (1 - FOUL), t, 1);
    if (t > tC) { // a trill of three or four chirps
      let tt = t; const n = 3 + (Math.random() * 2 | 0);
      for (let k = 0; k < n; k++) { cg.gain.setValueAtTime(0, tt); cg.gain.linearRampToValueAtTime(1, tt + 0.012); cg.gain.linearRampToValueAtTime(0, tt + 0.03); tt += 0.042; }
      tC = tt + 0.25 + Math.random() * 0.9;
    }
    // a gull calls from where one is flying: a few falling cries
    // songbirds, where a course has them: a few quick notes, rising or falling, from somewhere in the trees
    if (TH.songbirds && !FOUL && t > tS) {
      const f = 2700 + Math.random() * 2300, n = 2 + (Math.random() * 4 | 0), pan = Math.random() * 1.6 - 0.8, vol = (0.005 + Math.random() * 0.011) * (1 - high); let tt = t;
      for (let k = 0; k < n; k++) { const d = 0.05 + Math.random() * 0.09, up = Math.random() < 0.5; play(cry, tt, f * (up ? 0.86 : 1.16), f * (up ? 1.16 : 0.86), d, vol, 0.012, pan); tt += d + 0.04 + Math.random() * 0.07; }
      tS = tt + (1.2 + Math.random() * 6) / TH.songbirds;
    }
    // a peacock calls, where there are peacocks: two loud notes, the second one long and falling
    if (TH.peacock && t > tP) { const f = 820 + Math.random() * 120, pan = Math.random() * 1.6 - 0.8, vol = (0.012 + Math.random() * 0.02) * (1 - high);
      play(cry, t, f * 0.8, f * 1.25, 0.16, vol, 0.03, pan); play(cry, t + 0.2, f * 1.3, f * 0.78, 0.55, vol, 0.04, pan); tP = t + 14 + Math.random() * 34; }
    if (t > tG && TH.kites) {   // a kite calls from where one is turning: a thin whistle that falls away into a quaver
      const i = (Math.random() * TH.kites | 0) * 8, f = 3000 + Math.random() * 400, n = 5 + (Math.random() * 4 | 0); let tt = t + 0.34;
      place(BIRDS.I[i], BIRDS.I[i + 2], 160); const v = 0.03 * PL[1] + 0.004;
      play(cry, t, f, f * 0.8, 0.3, v, 0.04, PL[0]);
      for (let k = 0; k < n; k++) { play(cry, tt, f * 0.84, f * 0.74, 0.07, v * (1 - k / (n + 3)), 0.015, PL[0]); tt += 0.085; }
      tG = t + 9 + Math.random() * 24;
    }
    if (t > tG && HO.land) {   // (inland: the one long falling cry of a hawk, now and then)
      const i = (Math.random() * 4 | 0) * 8, f = 2500 + Math.random() * 300;
      place(BIRDS.I[i], BIRDS.I[i + 2], 140); play(cry, t, f, f * 0.62, 0.9, 0.035 * PL[1] + 0.004, 0.05, PL[0]);
      tG = t + 18 + Math.random() * 40;
    }
    if (t > tG) {
      const i = (Math.random() * 6 | 0) * 8, n = 2 + (Math.random() * 4 | 0), f = 1500 + Math.random() * 500; let tt = t;
      place(BIRDS.I[i], BIRDS.I[i + 2], 70);
      for (let k = 0; k < n; k++) { const d = k ? 0.16 + Math.random() * 0.08 : 0.4; play(cry, tt, f * 1.25, f * (k ? 0.85 : 0.7), d, (0.05 * PL[1] + 0.004) * (1 - k / (n + 2)), 0.03, PL[0]); tt += d + 0.07; }
      tG = t + 5 + Math.random() * 16;
    }
    // footsteps: soft in sand and grass, a splash in the water; a heavier one on landing
    for (; done < stepN; done++) {
      const w = stepW > 0.1, k = min(stepV / 6, 1), tt = t + 0.004;
      if (w) { puff(tt, 'bandpass', 700 + Math.random() * 500, 0.7, 0.22, 0.10 + 0.08 * k, 0); puff(tt + 0.03, 'highpass', 2500, 0.5, 0.25, 0.03, 0); }
      else { puff(tt, 'lowpass', 170 + Math.random() * 60, 0.8, 0.07, 0.12 + 0.1 * k, 0); puff(tt + 0.01, 'bandpass', 3200 + Math.random() * 2500, 0.6, 0.07 + Math.random() * 0.05, 0.02 + 0.025 * k, (Math.random() - 0.5) * 0.3); }
    }
    if (landV > 0) { puff(t, 'lowpass', 110, 0.8, 0.14, min(0.2 + landV * 0.05, 0.5), 0); puff(t + 0.01, 'bandpass', 1800, 0.6, 0.12, 0.05, 0); landV = 0; }
    // the game: what the club and the ball did since the last tick
    for (let i = 0; i < sfxN; i++) {
      const k = SFX[i * 2], v = SFX[i * 2 + 1];
      place(B[0], B[2], 45);
      if (k === 1) { // a full shot: the rush of the club, the crack of the ball
        puff(t, 'bandpass', 900, 0.5, 0.16, 0.05 + 0.06 * v, 0); puff(t + 0.07, 'highpass', 3800, 0.7, 0.03, 0.3 + 0.35 * v, 0); puff(t + 0.07, 'bandpass', 1500, 2, 0.05, 0.25 * v, 0); play(tone, t + 0.07, 2900, 2300, 0.03, 0.06 * v, 0.002, 0);
      } else if (k === 2) { puff(t, 'bandpass', 2400, 3, 0.03, 0.12 + 0.2 * v, 0); play(tone, t, 1900, 1700, 0.03, 0.03, 0.002, 0); } // a putt: a soft click
      else if (k === 3) puff(t, 'lowpass', 190, 0.9, 0.09, (0.1 + 0.35 * v) * (0.3 + 0.7 * PL[1]), PL[0]);                                    // bounce on turf
      else if (k === 4) { puff(t, 'lowpass', 260, 0.6, 0.12, (0.12 + 0.2 * v) * (0.3 + 0.7 * PL[1]), PL[0]); puff(t, 'highpass', 4500, 0.4, 0.1, 0.05 * PL[1], PL[0]); } // into sand
      else if (k === 5) { // into the water
        const g = 0.3 + 0.7 * PL[1]; puff(t, 'bandpass', 1300, 0.6, 0.3, 0.3 * g, PL[0]); puff(t + 0.05, 'highpass', 3000, 0.5, 0.4, 0.1 * g, PL[0]); play(tone, t, 320, 520, 0.12, 0.08 * g, 0.004, PL[0]);
      } else {
        // the ball drops into the cup: a tick off the rim, a short fall, a hollow knock on the bottom, then a few
        // bounces that come quicker and quieter as it settles
        const pan = PL[0] * 0.4; let tt = t + 0.14, lv = 1, gap = 0.115;
        puff(t, 'bandpass', 3400, 3, 0.012, 0.1, pan);
        for (let j = 0; j < 6; j++) {
          const f = 610 + Math.random() * 90 + j * 45;
          puff(tt, 'bandpass', f, 9, 0.06, 0.6 * lv, pan);                       // the hollow of the cup ringing
          puff(tt, 'bandpass', f * 3.1, 4, 0.014, 0.2 * lv, pan);                // the click of the ball on it
          play(tone, tt, f * 0.5, f * 0.43, 0.07, 0.14 * lv, 0.002, pan);        // and the knock underneath
          tt += gap * (0.92 + Math.random() * 0.16); gap *= 0.6; lv *= 0.58;
        }
      }
    }
    sfxN = 0;
  };
}
// called on every click / key / touch: builds the graph once and resumes it when the browser allows
function sound() {
  if (!AC) { AC = new AudioContext({ latencyHint: 'interactive' }); setInterval(mkSound(AC), 40); }
  if (AC.state === 'suspended' && !document.hidden) AC.resume();
}
const mute = () => { if (!AC) return; muted = !muted; OUT.gain.setTargetAtTime(muted ? 0 : VOL, AC.currentTime, 0.08); };
document.addEventListener('visibilitychange', () => { if (AC) document.hidden ? AC.suspend() : AC.resume(); });
