// Draws the home-screen icon, by code like everything else: an evening sky, a low sun, a green and its flag.
//   npm run icons   ->   ../icons/icon-512.png, icon-192.png, apple-touch-icon.png (180)
// No libraries: each pixel is worked out from the shapes below (nine samples a pixel, for smooth edges) and the
// PNG is written by hand. The picture fills the square to its corners, and everything that matters lies inside the
// middle four fifths, so a phone may crop it to a circle or a rounded square as it likes.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, '..', 'icons');
const mix = (a, b, t) => a + (b - a) * t, sat = (x) => Math.min(Math.max(x, 0), 1), ss = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// the colour at (u, v), both 0..1, v downwards
function scene(u, v) {
  // sky: deep blue overhead, through rose, to amber at the horizon
  let c = mix3(mix3([0.07, 0.13, 0.33], [0.50, 0.33, 0.44], ss(0.05, 0.42, v)), [1.0, 0.70, 0.34], ss(0.36, 0.64, v));
  // the sun and its glow
  const ds = Math.hypot(u - 0.67, v - 0.49);
  c = mix3(c, [1.0, 0.86, 0.55], 0.55 * Math.exp(-ds * ds / 0.03));
  if (ds < 0.095) c = [1.0, 0.95, 0.78];
  // a far ridge, blue with distance
  if (v > 0.60 + 0.022 * Math.sin(u * 7.3 + 0.6) + 0.012 * Math.sin(u * 17 + 2)) c = [0.20, 0.27, 0.36];
  // the fairway: a low green hill, darker towards the bottom, mown in stripes
  const hill = 0.685 + 0.035 * Math.sin(u * 3.1 + 1.2);
  if (v > hill) { const st = Math.floor((u + (v - hill) * 0.9) * 9) & 1; c = mix3([0.17, 0.44, 0.17], [0.07, 0.25, 0.10], ss(hill, 1.0, v)); c = c.map((x) => x * (st ? 1.07 : 0.95)); }
  // the green: a paler oval
  const g = Math.hypot((u - 0.44) / 0.30, (v - 0.775) / 0.062);
  if (g < 1) c = mix3([0.40, 0.72, 0.30], [0.30, 0.60, 0.24], g * g);
  // the cup, the ball and its shadow
  if (Math.hypot((u - 0.40) / 0.020, (v - 0.772) / 0.008) < 1) c = [0.03, 0.06, 0.03];
  if (Math.hypot((u - 0.585) / 0.034, (v - 0.802) / 0.010) < 1) c = c.map((x) => x * 0.6);
  if (Math.hypot(u - 0.575, v - 0.782) < 0.024) c = mix3([1, 1, 0.97], [0.78, 0.80, 0.84], ss(-0.02, 0.03, (u - 0.575) * 0.5 + (v - 0.782)));
  // the flagstick, and the flag flying from the top of it
  if (Math.abs(u - 0.40) < 0.0075 && v > 0.33 && v < 0.772) c = [0.96, 0.94, 0.86];
  { const t = (u - 0.4075) / 0.19, w = 0.062 * (1 - t) * (1 + 0.10 * Math.sin(t * 7)); if (t > 0 && t < 1 && Math.abs(v - (0.392 + 0.012 * Math.sin(t * 6))) < w) c = mix3([0.86, 0.15, 0.12], [0.62, 0.08, 0.08], t * 0.7 + 0.3 * Math.sin(t * 7) ** 2); }
  return c;
}

// one PNG, N pixels square, nine samples a pixel
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let r = ~0; for (const x of b) r = crcT[(r ^ x) & 255] ^ (r >>> 8); return ~r >>> 0; };
const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
function png(N) {
  const raw = Buffer.alloc((N * 3 + 1) * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = [0, 0, 0];
    for (let sj = 0; sj < 3; sj++) for (let si = 0; si < 3; si++) { const c = scene((i + (si + 0.5) / 3) / N, (j + (sj + 0.5) / 3) / N); a[0] += c[0]; a[1] += c[1]; a[2] += c[2]; }
    const o = j * (N * 3 + 1) + 1 + i * 3; for (let k = 0; k < 3; k++) raw[o + k] = Math.round(255 * Math.pow(sat(a[k] / 9), 1));
  }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(N, 0); ih.writeUInt32BE(N, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync(out, { recursive: true });
for (const [name, n] of [['icon-512.png', 512], ['icon-192.png', 192], ['apple-touch-icon.png', 180]]) { const b = png(n); writeFileSync(path.join(out, name), b); console.log(`icons/${name}: ${n} x ${n}, ${(b.length / 1024).toFixed(1)} kB`); }
