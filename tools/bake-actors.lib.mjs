import '../tools/node-env.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { clamp, mix } from '../src/gfx/lanterns.js';
export * from '../src/gfx/lanterns.js';
export { createCanvas };
export function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const NT = (() => { const r = rng(7), a = new Float32Array(65536); for (let i = 0; i < 65536; i++) a[i] = r(); return a; })();
export function vn(x, y) { const X = Math.floor(x), Y = Math.floor(y); let u = x - X, v = y - Y; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const g = (i, j) => NT[(i & 255) + ((j & 255) << 8)]; return mix(mix(g(X, Y), g(X + 1, Y), u), mix(g(X, Y + 1), g(X + 1, Y + 1), u), v); }
export function fbm(x, y, o = 4) { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * vn(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 5.7; a *= .5; } return s / (1 - .5 ** o); }
export function blur(a, w, h, r, pass = 2) { if (r < .5) return a.slice(); let A = a.slice(), B = new Float32Array(a.length); r = Math.max(1, Math.round(r)); const n = 2 * r + 1;
  for (let p = 0; p < pass; p++) {
    for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let x = -r; x <= r; x++) s += x >= 0 && x < w ? A[o + x] : 0; for (let x = 0; x < w; x++) { B[o + x] = s / n; s += (x + r + 1 < w ? A[o + x + r + 1] : 0) - (x - r >= 0 ? A[o + x - r] : 0); } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += y >= 0 && y < h ? B[y * w + x] : 0; for (let y = 0; y < h; y++) { A[y * w + x] = s / n; s += (y + r + 1 < h ? B[(y + r + 1) * w + x] : 0) - (y - r >= 0 ? B[(y - r) * w + x] : 0); } }
  } return A; }
export function layer(b, k, fn) { const w = Math.ceil((b[2] - b[0]) * k), h = Math.ceil((b[3] - b[1]) * k), c = createCanvas(w, h), x = c.getContext('2d'); x.scale(k, k); x.translate(-b[0], -b[1]); x.lineCap = 'round'; x.lineJoin = 'round'; if (fn) fn(x); return c; }
export const data = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
export const alpha = c => { const d = data(c), a = new Float32Array(d.length / 4); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255; return a; };
export function put(w, h, f) { const c = createCanvas(w, h), x = c.getContext('2d'), im = x.createImageData(w, h), o = [0, 0, 0, 0]; for (let y = 0, i = 0; y < h; y++) for (let X = 0; X < w; X++, i++) { f(o, i, X, y); im.data[i * 4] = clamp(o[0]) * 255; im.data[i * 4 + 1] = clamp(o[1]) * 255; im.data[i * 4 + 2] = clamp(o[2]) * 255; im.data[i * 4 + 3] = clamp(o[3]) * 255; } x.putImageData(im, 0, 0); return c; }
const fib = (() => { const c = createCanvas(512, 512), x = c.getContext('2d'), r = rng(3); for (let i = 0; i < 1500; i++) { const a = r() * 7, l = 6 + r() * 22, X = r() * 512, Y = r() * 512; x.strokeStyle = r() < .5 ? `rgba(255,255,255,${.1 + r() * .3})` : `rgba(0,0,0,${.1 + r() * .3})`; x.lineWidth = .5 + r(); x.beginPath(); x.moveTo(X, Y); x.quadraticCurveTo(X + Math.cos(a) * l * .6, Y + Math.sin(a) * l * .4, X + Math.cos(a + .5) * l, Y + Math.sin(a + .5) * l); x.stroke(); } const d = data(c), o = new Float32Array(262144); for (let i = 0; i < o.length; i++) o[i] = (d[i * 4] / 255 - .5) * d[i * 4 + 3] / 255; return (X, Y) => o[(X & 511) + ((Y & 511) << 9)]; })();
export const fibre = fib;
// ---- glowing paper over ribs. returns {lit,cold}
export function lantern({ box: b, k = 2, paint, ribs, trim, flames = [], amb = .34, R = 5, gain = 1 }) {
  const p = layer(b, k, paint), w = p.width, h = p.height, d = data(p), a = alpha(p), rr = ribs ? alpha(layer(b, k, ribs)) : new Float32Array(w * h), b1 = blur(a, w, h, R * k * .4), b2 = blur(a, w, h, R * k), bl = blur(a, w, h, 1), rs = blur(rr, w, h, R * k * .45), t = trim ? layer(b, k, trim) : null;
  const S = (lit) => { const c = put(w, h, (o, i, X, Y) => {
    const al = a[i]; o[3] = al; if (al < .004) { o[0] = o[1] = o[2] = 0; return; }
    const ux = X / k + b[0], uy = Y / k + b[1], dm = clamp((b1[i] * .5 + b2[i] * .5 - .42) * 1.9); let f = 0; for (const q of flames) f += (q[3] || 1) / (1 + ((ux - q[0]) ** 2 + (uy - q[1]) ** 2) / (q[2] * q[2]));
    const n = 1 + fib(X, Y) * .34 + (fbm(X / k * .16, Y / k * .16, 3) - .5) * .28, puff = 1 - clamp(rs[i] * 1.6) * .35, e = clamp((al - bl[i]) * 3.2);
    let r = d[i * 4] / 255, g = d[i * 4 + 1] / 255, B = d[i * 4 + 2] / 255;
    if (lit) { const L = (amb + f * 1.02 * gain * (.5 + .5 * dm)) * n * puff, co = f * f * .34 * dm * puff, dn = 1 + (1 - dm) * .45; r = r ** (dn * .9) * L * 1.1 + co; g = g ** dn * L * 1.0 + co * .72; B = B ** dn * L * .92 + co * .34; const q = 1 - rr[i] * .62; r = r * q + e * .75; g = g * q + e * .56; B = B * q + e * .34; }
    else { const y = (r * .4 + g * .45 + B * .15), L = (.2 + .26 * dm) * n * puff * (1 - rr[i] * .5) * (.8 + .5 * (1 - Y / h)); r = mix(y, r, .22) * L * .82 + e * .13; g = mix(y, g, .22) * L * .92 + e * .17; B = mix(y, B, .22) * L * 1.16 + e * .25; }
    o[0] = r; o[1] = g; o[2] = B; });
    if (t) { const x = c.getContext('2d'); if (lit) x.drawImage(t, 0, 0); else { const tc = createCanvas(w, h), q = tc.getContext('2d'); q.drawImage(t, 0, 0); q.globalCompositeOperation = 'source-atop'; q.fillStyle = 'rgba(28,34,52,.78)'; q.fillRect(0, 0, w, h); x.drawImage(tc, 0, 0); } }
    return c; };
  return { lit: S(true), cold: S(false), ox: -b[0] * k, oy: -b[1] * k, k };
}
// ---- wet ink / carved relief. paint gives colour+mask, forms = extra raised masks, carve = grooves, cut = overlay
export function ink({ box: b, k = 2, paint, forms = [], carve, cut, R = 8, warp = 1, bleed = 1, L = [-.55, -.78, .5], rim = [.5, .68, 1], rimA = 1, spec = .8, gran = 1, under = [.9, .5, .3], underA = .12, depth = 1 }) {
  const p = layer(b, k, paint), w = p.width, h = p.height, s0 = data(p), W = new Float32Array(w * h * 4);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const am = warp * k * 2.2, X = clamp(Math.round(x + (fbm(x / k * .13, y / k * .13, 2) - .5) * am * 2), 0, w - 1), Y = clamp(Math.round(y + (fbm(x / k * .13 + 40, y / k * .13, 2) - .5) * am * 2), 0, h - 1), j = (Y * w + X) * 4; W[i * 4] = s0[j] / 255; W[i * 4 + 1] = s0[j + 1] / 255; W[i * 4 + 2] = s0[j + 2] / 255; W[i * 4 + 3] = s0[j + 3] / 255; }
  let a = new Float32Array(w * h); for (let i = 0; i < a.length; i++) a[i] = W[i * 4 + 3]; if (warp) a = blur(a, w, h, .6, 1);
  const H = new Float32Array(w * h), add = (m, g, rr) => { const u = blur(m, w, h, rr * k * .35), v = blur(m, w, h, rr * k); for (let i = 0; i < H.length; i++) { const t = clamp(u[i] * .45 + v[i] * .75 - .32); H[i] += Math.sqrt(t) * g * rr * m[i]; } };
  add(a, 1 * depth, R); for (const f of forms) add(alpha(layer(b, k, f[0] || f)), f[1] || .6, f[2] || R * .6);
  if (carve) { const c = blur(alpha(layer(b, k, carve)), w, h, .8, 1); for (let i = 0; i < H.length; i++) H[i] -= c[i] * 1.6; }
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) H[i] += (fbm(x / k * .16, y / k * .16, 2) - .5) * .9 * gran;
  const Hs = blur(H, w, h, 1, 1), dome = blur(a, w, h, R * k * .5), ha = blur(a, w, h, 2.4 * k), ll = Math.hypot(...L), l = L.map(v => v / ll);
  const c = put(w, h, (o, i, x, y) => {
    const A = a[i], X = Math.min(w - 2, Math.max(1, x)), Y = Math.min(h - 2, Math.max(1, y)), j = Y * w + X; let nx = -(Hs[j + 1] - Hs[j - 1]) * k * .5, ny = -(Hs[j + w] - Hs[j - w]) * k * .5; const q = Math.hypot(nx, ny, 1); nx /= q; ny /= q; const nz = 1 / q;
    const df = Math.max(0, nx * l[0] + ny * l[1] + nz * l[2]), hz = l[2] + 1, hl = Math.hypot(l[0], l[1], hz), sp = Math.max(0, (nx * l[0] + ny * l[1] + nz * hz) / hl) ** 46 * spec, ed = clamp((dome[i] - .4) * 1.7), rm = (1 - nz) ** 1.4 * Math.max(0, nx * l[0] + ny * l[1]) * 1.25 * rimA, un = (1 - nz) * Math.max(0, ny) * underA * 3, n = fbm(x / k * .09 + 9, y / k * .09, 4), pool = .62 + .75 * n * gran + .3 * (1 - gran);
    const f = pool * (.45 + .85 * df); o[0] = W[i * 4] * f + rm * rim[0] + sp * .8 + un * under[0]; o[1] = W[i * 4 + 1] * f + rm * rim[1] + sp * .88 + un * under[1]; o[2] = W[i * 4 + 2] * f + rm * rim[2] + sp + un * under[2];
    o[3] = A; if (bleed && A < .98) { const hh = clamp(ha[i] * (.5 + 1.6 * fbm(x / k * .2, y / k * .2, 2)) - .06) * .5 * bleed * (1 - A); const t = A + hh; if (t > .003) { const m = A / t; o[0] = o[0] * m + .035 * (1 - m); o[1] = o[1] * m + .045 * (1 - m); o[2] = o[2] * m + .12 * (1 - m); } o[3] = t; } });
  if (cut) c.getContext('2d').drawImage(layer(b, k, cut), 0, 0);
  return { c, ox: -b[0] * k, oy: -b[1] * k, k };
}
export const lg = (x, x0, y0, x1, y1, ...s) => { const g = x.createLinearGradient(x0, y0, x1, y1); s.forEach((c, i) => g.addColorStop(i / (s.length - 1), c)); return g; };
export const rg = (x, X, Y, r, ...s) => { const g = x.createRadialGradient(X, Y, 0, X, Y, r); s.forEach((c, i) => g.addColorStop(i / (s.length - 1), c)); return g; };
export function clipIn(x, path, fn) { x.save(); x.beginPath(); path(x); x.clip(); fn(x); x.restore(); }
// ---- pack
export function pack(items, W = 2048) { // items {name:{c,ox,oy,k}}
  const L = Object.entries(items).map(([n, s]) => { const { c } = s, w = c.width, h = c.height, d = data(c); let x0 = w, y0 = h, x1 = 0, y1 = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 3) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return { n, s, x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; }).sort((a, b) => b.h - a.h);
  let X = 2, Y = 2, rh = 0; for (const i of L) { if (X + i.w + 2 > W) { X = 2; Y += rh + 3; rh = 0; } i.X = X; i.Y = Y; X += i.w + 3; rh = Math.max(rh, i.h); } const c = createCanvas(W, Y + rh + 2), x = c.getContext('2d'), m = {}; for (const i of L) { x.drawImage(i.s.c, i.x0, i.y0, i.w, i.h, i.X, i.Y, i.w, i.h); m[i.n] = [i.X, i.Y, i.w, i.h, +(i.s.ox - i.x0).toFixed(1), +(i.s.oy - i.y0).toFixed(1), i.s.k]; } return { c, m };
}
