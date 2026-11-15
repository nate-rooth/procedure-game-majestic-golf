// ============================================================================
// math + procedural helpers (load-time only unless noted)
// ============================================================================
const { sin, cos, sqrt, min, max, abs, floor, PI, pow, atan2, hypot, exp, round, sign } = Math;
const TAU = PI * 2;
// every random stream and the noise lattice start from the seed
let SEED0 = Math.imul(SEED + 1, 0x9E3779B1) | 0;
let _seed = SEED0;
// each hole grows its land from its own variation of the seed (k = 0 is the seed itself)
const reseed = (k) => { SEED0 = Math.imul(SEED + 1 + k * 7919, 0x9E3779B1) | 0; _seed = SEED0; };
const rnd = () => {
  _seed = (_seed + 0x6D2B79F5) | 0;
  let t = Math.imul(_seed ^ (_seed >>> 15), 1 | _seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const rr = (a, b) => a + (b - a) * rnd();
const ri = (a, b) => a + floor(rnd() * (b - a + 1)); // integer in [a, b]
const pick = (a) => a[floor(rnd() * a.length)];
// each generator system starts its own random stream, so the systems stay independent
const rseed = (s) => { _seed = (SEED0 + Math.imul(s, 7919)) | 0; };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const fract = (x) => x - floor(x);

const ihash = (x, y, z) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177) + SEED0) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const vnoise = (x, y, z) => {
  const ix = floor(x), iy = floor(y), iz = floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = mix(mix(ihash(ix, iy, iz), ihash(ix + 1, iy, iz), fx), mix(ihash(ix, iy + 1, iz), ihash(ix + 1, iy + 1, iz), fx), fy);
  const b = mix(mix(ihash(ix, iy, iz + 1), ihash(ix + 1, iy, iz + 1), fx), mix(ihash(ix, iy + 1, iz + 1), ihash(ix + 1, iy + 1, iz + 1), fx), fy);
  return mix(a, b, fz);
};
const fbm = (x, y, z, o = 4) => {
  let a = 0.5, s = 0;
  for (let i = 0; i < o; i++) { s += a * vnoise(x, y, z); x = x * 2.03 + 17.1; y = y * 2.03 + 31.7; z = z * 2.03 + 5.3; a *= 0.5; }
  return s / (1 - 2 * a);
};
// 2D versions (a quarter of the lattice lookups): `c` picks an independent noise channel
const vnoise2 = (x, z, c) => {
  const ix = floor(x), iz = floor(z);
  let fx = x - ix, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  return mix(mix(ihash(ix, c, iz), ihash(ix + 1, c, iz), fx), mix(ihash(ix, c, iz + 1), ihash(ix + 1, c, iz + 1), fx), fz);
};
const fbm2 = (x, z, o = 4, c = 0) => {
  let a = 0.5, s = 0;
  for (let i = 0; i < o; i++) { s += a * vnoise2(x, z, c + i * 7); x = x * 2.03 + 17.1; z = z * 2.03 + 5.3; a *= 0.5; }
  return s / (1 - 2 * a);
};

// small vector helpers (return plain arrays; load-time only)
const vadd = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const vnorm = (a) => { const l = hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vlerp = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
// quaternion helpers
const qAxis = (x, y, z, a) => { const l = hypot(x, y, z) || 1, s = sin(a / 2) / l; return [x * s, y * s, z * s, cos(a / 2)]; };
const qMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qRand = () => { const q = [rr(-1, 1), rr(-1, 1), rr(-1, 1), rr(-1, 1)]; const l = hypot(...q) || 1; return q.map((v) => v / l); };
const qRot = (q, v) => {
  const cx = q[1] * v[2] - q[2] * v[1] + q[3] * v[0], cy = q[2] * v[0] - q[0] * v[2] + q[3] * v[1], cz = q[0] * v[1] - q[1] * v[0] + q[3] * v[2];
  return [v[0] + 2 * (q[1] * cz - q[2] * cy), v[1] + 2 * (q[2] * cx - q[0] * cz), v[2] + 2 * (q[0] * cy - q[1] * cx)];
};
// shortest rotation taking +Y to n
const qFromY = (nx, ny, nz) => {
  if (ny < -0.9999) return [1, 0, 0, 0];
  const q = [nz, 0, -nx, 1 + ny]; const l = hypot(...q); return q.map((v) => v / l);
};

// ---------------------------------------------------------------- naive surface nets
// D: scalar field (>0 inside), dims nx,ny,nz. Returns grid-space positions + triangle indices.
function surfaceNets(D, nx, ny, nz) {
  let pos = new Float32Array(1 << 16), nv = 0;
  let idx = new Uint32Array(1 << 17), ni = 0;
  const sl = nx * ny;
  let cur = new Int32Array(sl), prev = new Int32Array(sl);
  for (let z = 0; z < nz - 1; z++) {
    for (let y = 0; y < ny - 1; y++) {
      let i0 = nx * (y + ny * z);
      for (let x = 0; x < nx - 1; x++, i0++) {
        const d0 = D[i0], d1 = D[i0 + 1], d2 = D[i0 + nx], d3 = D[i0 + nx + 1];
        const d4 = D[i0 + sl], d5 = D[i0 + sl + 1], d6 = D[i0 + sl + nx], d7 = D[i0 + sl + nx + 1];
        const m = (d0 > 0) | ((d1 > 0) << 1) | ((d2 > 0) << 2) | ((d3 > 0) << 3) | ((d4 > 0) << 4) | ((d5 > 0) << 5) | ((d6 > 0) << 6) | ((d7 > 0) << 7);
        if (m === 0 || m === 255) continue;
        let sx = 0, sy = 0, sz = 0, n = 0, t;
        if ((d0 > 0) !== (d1 > 0)) { t = d0 / (d0 - d1); sx += t; n++; }
        if ((d2 > 0) !== (d3 > 0)) { t = d2 / (d2 - d3); sx += t; sy += 1; n++; }
        if ((d4 > 0) !== (d5 > 0)) { t = d4 / (d4 - d5); sx += t; sz += 1; n++; }
        if ((d6 > 0) !== (d7 > 0)) { t = d6 / (d6 - d7); sx += t; sy += 1; sz += 1; n++; }
        if ((d0 > 0) !== (d2 > 0)) { t = d0 / (d0 - d2); sy += t; n++; }
        if ((d1 > 0) !== (d3 > 0)) { t = d1 / (d1 - d3); sy += t; sx += 1; n++; }
        if ((d4 > 0) !== (d6 > 0)) { t = d4 / (d4 - d6); sy += t; sz += 1; n++; }
        if ((d5 > 0) !== (d7 > 0)) { t = d5 / (d5 - d7); sy += t; sx += 1; sz += 1; n++; }
        if ((d0 > 0) !== (d4 > 0)) { t = d0 / (d0 - d4); sz += t; n++; }
        if ((d1 > 0) !== (d5 > 0)) { t = d1 / (d1 - d5); sz += t; sx += 1; n++; }
        if ((d2 > 0) !== (d6 > 0)) { t = d2 / (d2 - d6); sz += t; sy += 1; n++; }
        if ((d3 > 0) !== (d7 > 0)) { t = d3 / (d3 - d7); sz += t; sx += 1; sy += 1; n++; }
        if (nv * 3 + 3 > pos.length) { const p2 = new Float32Array(pos.length * 2); p2.set(pos); pos = p2; }
        const vi = nv++;
        pos[vi * 3] = x + sx / n; pos[vi * 3 + 1] = y + sy / n; pos[vi * 3 + 2] = z + sz / n;
        const ci = x + nx * y;
        cur[ci] = vi;
        if (ni + 18 > idx.length) { const i2 = new Uint32Array(idx.length * 2); i2.set(idx); idx = i2; }
        const s0 = d0 > 0;
        let a, b, c, d;
        if ((d1 > 0) !== s0 && y > 0 && z > 0) {
          a = vi; b = cur[ci - nx]; c = prev[ci - nx]; d = prev[ci];
          if (s0) { idx[ni++] = a; idx[ni++] = b; idx[ni++] = c; idx[ni++] = a; idx[ni++] = c; idx[ni++] = d; }
          else { idx[ni++] = a; idx[ni++] = c; idx[ni++] = b; idx[ni++] = a; idx[ni++] = d; idx[ni++] = c; }
        }
        if ((d2 > 0) !== s0 && x > 0 && z > 0) {
          a = vi; b = prev[ci]; c = prev[ci - 1]; d = cur[ci - 1];
          if (s0) { idx[ni++] = a; idx[ni++] = b; idx[ni++] = c; idx[ni++] = a; idx[ni++] = c; idx[ni++] = d; }
          else { idx[ni++] = a; idx[ni++] = c; idx[ni++] = b; idx[ni++] = a; idx[ni++] = d; idx[ni++] = c; }
        }
        if ((d4 > 0) !== s0 && x > 0 && y > 0) {
          a = vi; b = cur[ci - 1]; c = cur[ci - 1 - nx]; d = cur[ci - nx];
          if (s0) { idx[ni++] = a; idx[ni++] = b; idx[ni++] = c; idx[ni++] = a; idx[ni++] = c; idx[ni++] = d; }
          else { idx[ni++] = a; idx[ni++] = c; idx[ni++] = b; idx[ni++] = a; idx[ni++] = d; idx[ni++] = c; }
        }
      }
    }
    const tmp = cur; cur = prev; prev = tmp;
  }
  return { pos: pos.subarray(0, nv * 3), idx: idx.subarray(0, ni), nv, ni };
}

// ---------------------------------------------------------------- mesh builder (solid vertex format: f32x3 pos, snorm8x4 normal+aux)
class Mesh {
  constructor() { this.p = []; this.i = []; this.aux = []; }
  v(x, y, z, aux = 1) { this.p.push(x, y, z); this.aux.push(aux); return this.p.length / 3 - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  // Round tube along a polyline. rad(k, angle) is the radius at point k, aux(k) the value stored next to the normal.
  tube(pts, rad, sides = 6, capEnd = true, auxFn = null) {
    const rings = [];
    let ux = 0.31, uy = 0.3, uz = 0.9;
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k], a = pts[max(k - 1, 0)], b = pts[min(k + 1, pts.length - 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const tl = hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      let sx = uy * tz - uz * ty, sy = uz * tx - ux * tz, sz = ux * ty - uy * tx; const sl = hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
      ux = ty * sz - tz * sy; uy = tz * sx - tx * sz; uz = tx * sy - ty * sx;
      const ring = [], ax = auxFn ? auxFn(k) : 1;
      for (let s = 0; s < sides; s++) {
        const an = s / sides * TAU, r = typeof rad === 'function' ? rad(k, an) : rad;
        ring.push(this.v(p[0] + (sx * cos(an) + ux * sin(an)) * r, p[1] + (sy * cos(an) + uy * sin(an)) * r, p[2] + (sz * cos(an) + uz * sin(an)) * r, ax));
      }
      rings.push(ring);
    }
    for (let k = 0; k < rings.length - 1; k++) for (let s = 0; s < sides; s++) {
      const s2 = (s + 1) % sides; this.quad(rings[k][s], rings[k][s2], rings[k + 1][s2], rings[k + 1][s]);
    }
    if (capEnd) { const e = pts[pts.length - 1], c = this.v(e[0], e[1], e[2], auxFn ? auxFn(pts.length - 1) : 1); const r = rings[rings.length - 1]; for (let s = 0; s < sides; s++) this.tri(r[s], r[(s + 1) % sides], c); }
    return rings;
  }
  // surface of revolution around +Y from a profile of [radius, height, aux]; lump(angle, height) scales the radius
  lathe(prof, seg, lump) {
    const rings = [];
    for (const [r, h, ax] of prof) { const ring = []; for (let s = 0; s < seg; s++) { const a = s / seg * TAU, rl = r * (lump ? lump(a, h) : 1); ring.push(this.v(cos(a) * rl, h, sin(a) * rl, ax === undefined ? 1 : ax)); } rings.push(ring); }
    for (let k = 0; k < rings.length - 1; k++) for (let s = 0; s < seg; s++) { const s2 = (s + 1) % seg; this.quad(rings[k][s], rings[k + 1][s], rings[k + 1][s2], rings[k][s2]); }
  }
  // append another mesh, scaled, rotated by quaternion q and moved
  add(o, x = 0, y = 0, z = 0, s = 1, q = null) {
    const n0 = this.p.length / 3;
    for (let k = 0; k < o.p.length; k += 3) { let v = [o.p[k] * s, o.p[k + 1] * s, o.p[k + 2] * s]; if (q) v = qRot(q, v); this.p.push(v[0] + x, v[1] + y, v[2] + z); }
    for (const a of o.aux) this.aux.push(a);
    for (const i of o.i) this.i.push(i + n0);
  }
  // returns {vb: ArrayBuffer, ib: Uint32Array}; normals area-weighted; aux -> normal.w
  build(nrmFn) {
    const n = this.p.length / 3, P = this.p, I = this.i, N = new Float32Array(n * 3);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) { N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; }
    }
    const vb = new ArrayBuffer(n * 16), f = new Float32Array(vb), s = new Int8Array(vb);
    for (let k = 0; k < n; k++) {
      let nx = N[k * 3], ny = N[k * 3 + 1], nz = N[k * 3 + 2];
      if (nrmFn) { const q = nrmFn(P[k * 3], P[k * 3 + 1], P[k * 3 + 2], nx, ny, nz); nx = q[0]; ny = q[1]; nz = q[2]; }
      const l = hypot(nx, ny, nz) || 1;
      f[k * 4] = P[k * 3]; f[k * 4 + 1] = P[k * 3 + 1]; f[k * 4 + 2] = P[k * 3 + 2];
      s[k * 16 + 12] = round(nx / l * 127); s[k * 16 + 13] = round(ny / l * 127); s[k * 16 + 14] = round(nz / l * 127); s[k * 16 + 15] = round(clamp(this.aux[k], -1, 1) * 127);
    }
    return { vb, ib: new Uint32Array(I), nv: n };
  }
}

// icosphere with shared vertices
function icosphere(sub, fn) {
  const m = new Mesh(), t = (1 + sqrt(5)) / 2;
  let V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((v) => { const l = hypot(...v); return v.map((c) => c / l); });
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let s = 0; s < sub; s++) {
    const cache = new Map(), F2 = [];
    const mid = (a, b) => {
      const key = a < b ? a * 65536 + b : b * 65536 + a;
      let r = cache.get(key);
      if (r === undefined) { const p = [0, 1, 2].map((k) => V[a][k] + V[b][k]); const l = hypot(...p); V.push(p.map((c) => c / l)); r = V.length - 1; cache.set(key, r); }
      return r;
    };
    for (const [a, b, c] of F) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); F2.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    F = F2;
  }
  for (const v of V) { const p = fn ? fn(v[0], v[1], v[2]) : v; m.v(p[0], p[1], p[2], p[3] === undefined ? 1 : p[3]); }
  for (const f of F) m.tri(f[0], f[1], f[2]);
  return m;
}

// ---------------------------------------------------------------- foliage card builder
// vertex format (20 bytes): f32x3 pos, snorm8x4 normal + sway weight, unorm8x4 u, v, occlusion, random
class Cards {
  constructor() { this.p = []; this.n = []; this.t = []; this.i = []; }
  // A strip from `b` along the unit vector `d`, `wid` wide across the unit vector `s`. Options: rows, cols (2 or 3),
  // droop (how far the strip sags over its length), curl (how far the side edges hang below the middle), wf (width
  // profile along the strip), nb + nk (direction the shading normal leans to, and how much), ao0/ao1 and sw0/sw1
  // (occlusion and sway weight at the base / tip), rnd (per-card random), v0/v1 (pattern range along the strip)
  card(b, d, s, len, wid, o = {}) {
    const rows = o.rows || 1, cols = o.cols || 2, droop = o.droop || 0, curl = o.curl || 0, nb = o.nb, nk = o.nk === undefined ? 0.5 : o.nk;
    const ao0 = o.ao0 === undefined ? 1 : o.ao0, ao1 = o.ao1 === undefined ? 1 : o.ao1, sw0 = o.sw0 || 0, sw1 = o.sw1 === undefined ? 1 : o.sw1;
    const rd = o.rnd === undefined ? rnd() : o.rnd, v0 = o.v0 || 0, v1 = o.v1 === undefined ? 1 : o.v1, base = this.p.length / 3;
    for (let r = 0; r <= rows; r++) {
      const t = r / rows, dl = len * t, cx = b[0] + d[0] * dl, cy = b[1] + d[1] * dl - droop * len * t * t, cz = b[2] + d[2] * dl;
      let tx = d[0], ty = d[1] - 2 * droop * t, tz = d[2]; const tl = hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      let nx = s[1] * tz - s[2] * ty, ny = s[2] * tx - s[0] * tz, nz = s[0] * ty - s[1] * tx;
      const nl = hypot(nx, ny, nz) || 1, f = (nb ? nx * nb[0] + ny * nb[1] + nz * nb[2] : ny) < 0 ? -1 / nl : 1 / nl; nx *= f; ny *= f; nz *= f;
      const w = wid * (o.wf ? o.wf(t) : 1) / 2;
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1), e = u * 2 - 1, k = abs(e), sl = curl / max(wid / 2, 1e-3) * e;
        this.p.push(cx + s[0] * e * w - nx * curl * k, cy + s[1] * e * w - ny * curl * k, cz + s[2] * e * w - nz * curl * k);
        let mx = nx + s[0] * sl, my = ny + s[1] * sl, mz = nz + s[2] * sl; const ml = hypot(mx, my, mz) || 1;
        mx /= ml; my /= ml; mz /= ml;
        if (nb) { mx = mix(mx, nb[0], nk); my = mix(my, nb[1], nk); mz = mix(mz, nb[2], nk); }
        const l2 = hypot(mx, my, mz) || 1;
        this.n.push(mx / l2, my / l2, mz / l2, mix(sw0, sw1, t));
        this.t.push(u, mix(v0, v1, t), mix(ao0, ao1, t), rd);
      }
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols - 1; c++) { const a = base + r * cols + c; this.i.push(a, a + 1, a + cols + 1, a, a + cols + 1, a + cols); }
  }
  build() {
    const n = this.p.length / 3, vb = new ArrayBuffer(n * 20), f = new Float32Array(vb), s = new Int8Array(vb), u = new Uint8Array(vb);
    for (let k = 0; k < n; k++) {
      f[k * 5] = this.p[k * 3]; f[k * 5 + 1] = this.p[k * 3 + 1]; f[k * 5 + 2] = this.p[k * 3 + 2];
      for (let j = 0; j < 4; j++) { s[k * 20 + 12 + j] = round(clamp(this.n[k * 4 + j], -1, 1) * 127); u[k * 20 + 16 + j] = round(clamp(this.t[k * 4 + j], 0, 1) * 255); }
    }
    return { vb, ib: new Uint32Array(this.i), nv: n };
  }
}
