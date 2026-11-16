// ============================================================================
// sea birds: gulls wheeling over the beach and the dunes, a line of pelicans skimming the surf
// ============================================================================
// Each bird is one small mesh (a body and two hinged wings, bent in the vertex shader) and a path that is a plain
// function of time, so there is no state to keep. Wing length 1 in the mesh; the instance gives the real size.
function makeBirds() {
  rseed(50);
  const V = [], tri = (a, b, c) => V.push(...a, ...b, ...c);
  const nose = [0, 0, 0.55], tail = [0, 0, -0.5], top = [0, 0.07, 0.05], bot = [0, -0.06, 0.05], l = [-0.07, 0, 0.05], r = [0.07, 0, 0.05];
  tri(nose, top, r); tri(nose, l, top); tri(nose, r, bot); tri(nose, bot, l); tri(tail, r, top); tri(tail, top, l); tri(tail, bot, r); tri(tail, l, bot);
  for (const s of [-1, 1]) { // a wing: root, wrist and tip, leading and trailing edge
    const a0 = [s * 0.06, 0.02, 0.22], a1 = [s * 0.06, 0.02, -0.14], b0 = [s * 0.42, 0.02, 0.27], b1 = [s * 0.42, 0.02, -0.1], c0 = [s, 0.02, 0.05], c1 = [s * 0.9, 0.02, -0.13];
    tri(a0, b0, b1); tri(a0, b1, a1); tri(b0, c0, c1); tri(b0, c1, b1);
  }
  const NG = 11, NPL = 7, N = NG + NPL, nv = V.length / 3;
  const vb = buf(new Float32Array(V), BU.VERTEX), I = new Float32Array(N * 8), ib = device.createBuffer({ size: I.byteLength, usage: BU.VERTEX | BU.COPY_DST });
  // gulls: [centre x, z, radius, height, turning sense, phase, speed], set out again along each hole's shore
  const GU = [];
  let time = 0;
  return {
    n: N, I,
    // (inland there are no sea birds: a few hawks turn high over the hole instead)
    reset() { rseed(51); GU.length = 0; for (let i = 0; i < NG; i++) { const x = rr(-170, 170);
      if (HO.land) { const z = rr(-170, 170); GU.push([x, z, rr(30, 70), gh(x, z) + rr(45, 95), rnd() < 0.5 ? -1 : 1, rnd() * TAU, rr(8, 11)]); }
      else GU.push([x, T.zs(x) - rr(-25, 70), rr(14, 42), rr(9, 34), rnd() < 0.5 ? -1 : 1, rnd() * TAU, rr(7.5, 10.5)]); } },
    update(dt) {
      time += dt; const t = time;
      for (let i = 0; i < NG; i++) {
        // wide lazy circles that drift along the shore; mostly gliding, now and then a few beats
        const u = GU[i], o = i * 8, an = u[5] + t * u[6] / u[2] * u[4], cx = u[0] + 34 * sin(t * 0.021 + i * 1.7), cz = u[1] + 12 * sin(t * 0.017 + i);
        const inl = HO.land > 0, beat = inl ? 0 : sstep(0.5, 0.8, sin(t * 0.37 + i * 2.1));
        I[o] = cx + cos(an) * u[2]; I[o + 1] = u[3] + 3 * sin(t * 0.13 + i * 1.3); I[o + 2] = cz + sin(an) * u[2] * 0.8; I[o + 3] = inl ? (i < 4 ? 0.7 : 0) : 0.62;
        I[o + 4] = atan2(-sin(an) * u[4], cos(an) * 0.8 * u[4]); I[o + 5] = 0.1 + beat * 0.55 * sin(t * 8 + i); I[o + 6] = -0.4 * u[4] * (1 - beat * 0.5); I[o + 7] = inl ? 1 : 0;
      }
      for (let j = 0; j < NPL; j++) {
        // the pelicans follow the line of the breakers in single file; a spell of wingbeats runs down the line, then they glide
        const o = (NG + j) * 8, s = t * 8.5 - j * 5.2, x = ((s % 680) + 680) % 680 - 340, xc = clamp(x, -215, 215), xd = clamp(x + 2, -215, 215);
        const z = T.zs(xc) + 15 + 6 * sin(x * 0.015), z2 = T.zs(xd) + 15 + 6 * sin((x + 2) * 0.015), beat = sstep(0.1, 0.45, sin(t * 0.45 - j * 0.38));
        I[o] = x; I[o + 1] = 1.7 + 0.8 * sin(s * 0.023) + 0.12 * (j & 1); I[o + 2] = z; I[o + 3] = HO.land ? 0 : 1.08;
        I[o + 4] = atan2(2, z2 - z); I[o + 5] = 0.06 + beat * 0.5 * sin(t * 5.4 - j * 0.8); I[o + 6] = 0; I[o + 7] = TH.pelicans;   // (where there are no pelicans the line is of big white sea birds)
      }
    },
    draw(r) { Q.writeBuffer(ib, 0, I); r.setPipeline(pBird); r.setVertexBuffer(0, vb); r.setVertexBuffer(1, ib); r.draw(nv, N); },
  };
}
