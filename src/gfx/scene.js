// Paper light-box backdrops: baked parallax layers + gentle life (smoke, fog, stars, glints, fireflies, rain, lightning).
import { makeCanvas, loadImg, loadBin } from '../platform.js';
const TAU = Math.PI * 2, { sin, cos, abs, min, max } = Math;
let META = null; const IMG = {}, SC = new Map(); let cur = 'title', flashV = 0, lastT = 0, bolt = null, Q = 1;
const mod = (a, b) => ((a % b) + b) % b, frac = v => v - Math.floor(v), hash = i => frac(sin(i * 127.1 + 311.7) * 43758.5453);
const rgba = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;
const dots = new Map();
export function glowSprite(col) { // cached soft glow, 128px
  let c = dots.get(col); if (c) return c; c = makeCanvas(128, 128); const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, rgba(col, 1)); g.addColorStop(.12, rgba(col, .78)); g.addColorStop(.3, rgba(col, .4)); g.addColorStop(.55, rgba(col, .14)); g.addColorStop(.8, rgba(col, .035)); g.addColorStop(1, rgba(col, 0)); x.fillStyle = g; x.fillRect(0, 0, 128, 128); dots.set(col, c); return c;
}
const glow = (ctx, col, x, y, r, a, ry = r) => { if (a <= .004) return; ctx.globalAlpha = min(1, a); ctx.drawImage(glowSprite(col), x - r, y - ry, r * 2, ry * 2); };
let puff, fogS, starS;
function sprites() {
  if (puff) return;
  puff = makeCanvas(96, 96); let x = puff.getContext('2d'); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, px = 48 + cos(a) * 17, py = 48 + sin(a) * 14, g = x.createRadialGradient(px, py, 2, px, py, 27); g.addColorStop(0, 'rgba(214,224,226,.5)'); g.addColorStop(.7, 'rgba(196,210,218,.25)'); g.addColorStop(1, 'rgba(190,205,215,0)'); x.fillStyle = g; x.fillRect(0, 0, 96, 96); }
  fogS = makeCanvas(512, 128); x = fogS.getContext('2d'); for (let i = 0; i < 46; i++) { const px = 90 + hash(i) * 332, py = 64 + (hash(i + 50) - .5) * 44, r = 26 + hash(i + 99) * 46; x.save(); x.translate(px, py); x.scale(1.9, .8 * min(1, 60 / r)); const g = x.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, 'rgba(255,255,255,.13)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(-r, -r, 2 * r, 2 * r); x.restore(); }
  starS = makeCanvas(48, 48); x = starS.getContext('2d'); x.drawImage(glowSprite('#ffeec0'), 8, 8, 32, 32); x.strokeStyle = 'rgba(255,248,220,.9)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(24, 4); x.lineTo(24, 44); x.moveTo(4, 24); x.lineTo(44, 24); x.stroke(); x.globalCompositeOperation = 'destination-in'; const sg = x.createRadialGradient(24, 24, 1, 24, 24, 22); sg.addColorStop(0, '#fff'); sg.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = sg; x.fillRect(0, 0, 48, 48);
}
// fog: [after layer index, y, height, colour alpha, speed, count]
const FOG = { title: [[2, 640, 150, .5, 7, 3], [3, 560, 120, .22, 12, 2]], s1: [[1, 640, 170, .5, 6, 3], [2, 660, 160, .42, 12, 3], [3, 780, 150, .3, 20, 2]], s2: [[1, 560, 260, .6, 7, 2], [2, 650, 240, .55, 13, 2], [3, 720, 170, .5, 20, 2]], s3: [[1, 660, 150, .4, 8, 3], [2, 730, 130, .34, 16, 3]], boss: [[1, 760, 200, .4, 7, 3], [2, 800, 120, .3, 13, 3]], ending: [[2, 640, 160, .6, 7, 3], [3, 560, 120, .3, 12, 2]] };
const STARS = { title: [30, 330], s1: [34, 360], s3: [60, 480], boss: [46, 480] };
const MOTE = { title: ['#ffc46a', 14], s1: ['#ffb050', 16], s2: ['#d8ff9a', 22], s3: ['#cfc8ff', 16], boss: ['#ffe9b0', 20], ending: ['#fff0c0', 26] };
export async function loadScenes(onProg) {
  META = JSON.parse(new TextDecoder().decode(new Uint8Array(await loadBin('scenes/meta.json')))); sprites();
  const all = Object.values(META).flat(); let n = 0; for (const l of all) { l.sm = l.A.smoke.filter((_, i, a) => i % Math.ceil(a.length / 9) == 0); l.li = l.A.lit.filter((_, i, a) => i % Math.ceil(a.length / 26) == 0); }
  await Promise.all([0, 1, 2, 3].map(async k => { for (let i = k; i < all.length; i += 4) { IMG[all[i].n] = await loadImg('scenes/' + all[i].n + '.webp'); onProg && onProg(++n / all.length); } }));
}
function drawLayer(ctx, l, view, scroll, t, wind) {
  const im = IMG[l.n]; if (!im) return 0; const [ax, ay, f] = l.sway, top = l.id == 'top', sx = ax ? ax * sin(t * f * 1.9 + l.sp * 9) + wind * ax * .4 : 0, sy = ay ? ay * sin(t * f * 2.7 + l.sp * 5) + (top ? -ay : ay) : 0, y = l.y + sy;
  if (!l.loop && !ax && !ay && Q > 0) { const m = ctx.getTransform(), k = m.a, w = Math.round(view.w * k), h = Math.round(l.h * k), key = l.n + w + 'x' + h; let c = SC.get(l.n); if (!c || c.key != key) { const o = makeCanvas(w, h); o.getContext('2d').drawImage(im, (l.x - view.x) * k, 0, l.W * k, l.h * k); c = { key, o }; SC.delete(l.n); SC.set(l.n, c); if (SC.size > 5) SC.delete(SC.keys().next().value); } ctx.save(); ctx.setTransform(1, 0, 0, 1, Math.round(m.e + view.x * k), Math.round(m.f + y * k)); ctx.drawImage(c.o, 0, 0); ctx.restore(); return 0; }
  if (!l.loop) { ctx.drawImage(im, l.x + sx - ax * 1.6, y, l.W + ax * 3.2, l.h); return sx; }
  let x = -mod(scroll * l.sp, l.W) + sx; while (x > view.x - 40) x -= l.W; const w3 = l.W + 3 / l.s;
  if (l.bend && l.sp < .2) x += l.bend * .5 * (sin(t * .7) + wind) - l.bend;
  if (l.bend && l.sp > .2 && Q > .4) { const b = l.bend * (sin(t * .7 + l.sp * 11) * .55 + sin(t * 1.63 + l.sp * 4) * .25 + wind) / 900; ctx.save(); ctx.transform(1, 0, -b, 1, b * 900, 0); for (; x < view.x + view.w + 40; x += l.W) if (x + w3 > view.x - 40) ctx.drawImage(im, x, y, w3, l.h); ctx.restore(); }
  else for (; x < view.x + view.w; x += l.W) if (x + w3 > view.x) ctx.drawImage(im, x, y, w3, l.h);
  return sx;
}
const place = (l, ax, view, scroll) => { if (!l.loop) return ax; let x = mod(ax - scroll * l.sp - view.x + 120, l.W) + view.x - 120; return x; };
export const scene = {
  get id() { return cur; }, wind: 0,
  set(id) { if (id && id != cur) { cur = id; flashV = 0; } },
  setQuality(q) { Q = q; },
  flash(k = 1) { flashV = max(flashV, k); bolt = null; },
  get flashV() { return flashV; },
  back(ctx, view, { scroll = 0, time = 0, dark = 0, rain: rn = 0, wind = null } = {}) {
    const L = META && META[cur]; if (!L) { ctx.fillStyle = '#141a2e'; ctx.fillRect(view.x, view.y, view.w, view.h); return; }
    const dt = min(.1, max(0, time - lastT)); lastT = time; flashV = max(0, flashV - dt * (flashV > .6 ? 3.4 : 1.5)); const wx = wind ? wind.x : this.wind, wd = max(-2.5, min(2.5, Math.abs(wx) > 3 ? wx / 120 : wx)); const t = time, x0 = view.x, W = view.w;
    ctx.globalAlpha = 1; let li = 0;
    for (const l of L) {
      if (l.z != 'back') continue; const sx = drawLayer(ctx, l, view, scroll, t, wd);
      if (li == 0) this._sky(ctx, view, t, dark);
      const n9 = l.sm.length; if (n9 && Q > .4) { for (let i = 0; i < n9; i++) { const x = place(l, l.sm[i][0], view, scroll); if (x > x0 + W + 60) continue; const s = .5 + l.sp * 1.5; for (let k = 0; k < 4; k++) { const u = frac(t * .11 + k / 4 + hash(i) * 3), r = (10 + u * 36) * s; ctx.globalAlpha = .34 * sin(u * Math.PI) * (1 - u * .4); ctx.drawImage(puff, x + sx - r + (sin(u * 5 + i) * 9 + (wd * 30 - 14) * u * u) * s, l.sm[i][1] - u * 110 * s - r, r * 2, r * 2); } } }
      if (l.li.length) { ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < l.li.length; i++) { const p = l.li[i], x = place(l, p[0], view, scroll); if (x > x0 + W + 60) continue; const k = .10 + .10 * sin(t * (1.1 + hash(i) * 2.2) + i * 2.4) + .05 * sin(t * 7.3 + i); glow(ctx, '#ffae4e', x, p[1], p[2] * 2.2, k); } ctx.globalCompositeOperation = 'source-over'; }
      if (l.id == 'water') this._glints(ctx, l, view, scroll, t, rn);
      for (const [at, y, h, a, v, n] of FOG[cur] || []) if (at == li) for (let i = 0; i < n; i++) { const w = 1150 + 260 * hash(i + at), span = W + w * 1.2, x = x0 + mod(i * span / n + t * v * (.8 + .4 * hash(i * 7 + at)) - scroll * l.sp, span) - w * 1.05; ctx.globalAlpha = a * .5 * (.75 + .25 * sin(t * .3 + i * 2)) * (1 + rn * .5); ctx.drawImage(fogS, x, y - h / 2 + 12 * sin(t * .23 + i * 3), w, h); }
      ctx.globalAlpha = 1; li++;
    }
    // motes / fireflies
    const mo = MOTE[cur]; if (mo && Q > .3) { ctx.globalCompositeOperation = 'lighter'; const n = Math.round(mo[1] * Q); for (let i = 0; i < n; i++) { const sp = 6 + 14 * hash(i), x = x0 + mod(hash(i + 3) * W + t * sp * (1 + wd) - scroll * (.3 + hash(i) * .5) + 40 * sin(t * .4 + i), W), y = 260 + 560 * frac(hash(i + 8) - t * .006 * (cur == 's2' ? 0 : 1)) + 34 * sin(t * (.5 + hash(i)) + i * 1.7), b = max(0, sin(t * (.8 + hash(i + 2) * 1.6) + i * 2.1)); glow(ctx, mo[0], x, y, 11 + 9 * hash(i + 4), b * .8); } ctx.globalCompositeOperation = 'source-over'; }
    if (flashV > .02) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = min(1, flashV) * .3; ctx.fillStyle = '#a9c8f0'; ctx.fillRect(x0, 0, W, 900); ctx.globalCompositeOperation = 'source-over'; } ctx.globalAlpha = 1;
  },
  _sky(ctx, view, t) {
    const s = STARS[cur]; ctx.globalCompositeOperation = 'lighter';
    if (s) for (let i = 0; i < s[0]; i++) { const x = view.x + hash(i + 20) * view.w, y = 10 + hash(i + 70) * s[1], a = max(0, sin(t * (.5 + hash(i) * 1.7) + i * 3)); if (a < .08) continue; const r = 7 + 12 * hash(i + 31) * a; ctx.globalAlpha = a * .8; ctx.drawImage(starS, x - r, y - r, r * 2, r * 2); }
    if (cur == 'boss') glow(ctx, '#ffe7ac', 1390, 560, 520, .1 + .04 * sin(t * .8)); if (cur == 'ending') glow(ctx, '#fff0c8', 1130, 238, 330, .12 + .05 * sin(t * .8));
    if (flashV > .45) { if (!bolt) { bolt = []; let x = view.x + view.w * (.15 + .7 * Math.random()), y = -10; while (y < 560) { bolt.push([x, y]); x += (Math.random() - .5) * 90; y += 22 + Math.random() * 46; } } ctx.globalAlpha = min(1, flashV); ctx.lineJoin = 'round'; for (const [w, c] of [[16, 'rgba(150,190,255,.18)'], [6, 'rgba(190,215,255,.45)'], [2.4, '#ffffff']]) { ctx.lineWidth = w; ctx.strokeStyle = c; ctx.beginPath(); bolt.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); const m = bolt[5], q = bolt[8]; if (q) { ctx.moveTo(m[0], m[1]); ctx.lineTo(m[0] + 60, m[1] + 50); ctx.lineTo(m[0] + 90, m[1] + 120); } ctx.stroke(); } }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  },
  _glints(ctx, l, view, scroll, t, rn) {
    const sea = cur == 's3', col = sea ? '#e6e2ff' : '#effff0', n = (30 * Q) | 0; ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) { const cyc = t * (.35 + hash(i) * .5) + hash(i + 4), a = sin(frac(cyc) * Math.PI), k = Math.floor(cyc), y = (sea ? 800 : 800) + hash(i + k * 7.7) * 92, x = place(l, hash(i * 3 + k) * l.W, view, scroll); if (x > view.x + view.w) continue; const w = 14 + 34 * hash(i + 11) * (y - 760) / 120; glow(ctx, col, x, y, w * (.6 + .6 * a), a * .5, 2.6); }
    ctx.globalCompositeOperation = 'source-over';
    if (rn > .03 && !sea) { ctx.strokeStyle = '#e9fbf2'; ctx.lineWidth = 1.5; const m = (34 * rn * Q) | 0; for (let i = 0; i < m; i++) { const c = t * 1.9 + hash(i) * 9, k = Math.floor(c), u = c - k, y = 798 + hash(i + k * 3.1) * 90, x = view.x + mod(hash(i * 7 + k) * view.w - u * 12, view.w), r = 3 + u * 22 * (y - 740) / 120; ctx.globalAlpha = (1 - u) * .55; ctx.beginPath(); ctx.ellipse(x, y, r, r * .3, 0, 0, TAU); ctx.stroke(); if (u < .3) { ctx.beginPath(); ctx.moveTo(x - 3, y - 4 - u * 26); ctx.lineTo(x - 5, y - 9 - u * 30); ctx.moveTo(x + 3, y - 4 - u * 20); ctx.lineTo(x + 6, y - 8 - u * 24); ctx.stroke(); } } ctx.globalAlpha = 1; }
  },
  front(ctx, view, { scroll = 0, time = 0, rain: rn = 0, wind = null } = {}) {
    const L = META && META[cur]; if (!L) return; const wx = wind ? wind.x : this.wind, wd = max(-2.5, min(2.5, Math.abs(wx) > 3 ? wx / 120 : wx)); ctx.globalAlpha = 1;
    if (rn > .02) this._rain(ctx, view, time, rn * .8, wd, 0, 2);
    for (const l of L) if (l.z == 'front') drawLayer(ctx, l, view, scroll, time, wd);
    if (rn > .02) this._rain(ctx, view, time, rn, wd, 2, 3); ctx.globalAlpha = 1;
  },
  _rain(ctx, view, t, k, wd, a, b) { // batched streaks: one path per depth
    ctx.lineCap = 'round'; ctx.strokeStyle = '#dff0f2'; const tilt = -.14 + max(-.6, min(.6, wd * .3));
    for (let i = a; i < b; i++) { const n = ([110, 80, 34][i] * k * (.35 + .65 * Q)) | 0, v = [1050, 1450, 2000][i], L = [30, 58, 112][i]; for (let h = 0; h < 2; h++) { ctx.lineWidth = [1, 1.6, 2.8][i] * (h ? 1 : .8); ctx.globalAlpha = [.26, .34, .3][i] * (h ? 1 : .5); ctx.beginPath(); for (let j = 0; j < n; j++) { const q = j + i * 200, sp = v * (.85 + .3 * hash(q + 3)), c = t * sp / 1100 + hash(q), m = Math.floor(c), u = c - m, y = u * 1100 - 100, x = view.x - 80 + mod(hash(q * 1.7 + m * 3.1) * (view.w + 160) + y * tilt, view.w + 160), l = L * (.6 + .8 * hash(q + 9)) * (h ? .55 : 1.25); ctx.moveTo(x, y); ctx.lineTo(x - l * tilt, y - l); } ctx.stroke(); } }
  },
};
