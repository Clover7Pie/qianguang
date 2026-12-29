// Paper-cut UI kit: every panel, tag, seal and flame is painted once into a sprite, then blitted.
import { makeCanvas } from '../platform.js';
export const C = { ink: '#141a2e', paper: '#f4e6c8', red: '#d8432f', gold: '#f0b850', deep: '#0c1122', dim: '#6d6253', cream: '#fff6df' };
export const FONT = "'LXGW WenKai TC'", SERIF = "'Noto Serif TC'";
export const K = { s: 1, warn: null }; // K.s = backing pixels per logical px; K.warn = Map when checking layouts
export const setScale = s => { const q = s < 0.8 ? 0.7 : s < 1.05 ? 1 : 1.25; if (q !== K.s) { K.s = q; cache.clear(); } };
const rng = s => () => { s |= 0; s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hs = s => { let h = 7; for (const c of s) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return h; };
export const ease = t => { t = Math.max(0, Math.min(1, t)); return 1 - (1 - t) ** 3; }, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const backOut = t => { t = clamp(t); const c = 1.6; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };

// ---------- sprites
const cache = new Map();
export function sprite(key, w, h, pad, paint) {
  let e = cache.get(key);
  if (e) { cache.delete(key); cache.set(key, e); return e; }
  const s = K.s, c = makeCanvas(Math.ceil((w + pad * 2) * s), Math.ceil((h + pad * 2) * s)), x = c.getContext('2d');
  x.scale(s, s); x.translate(pad, pad); paint(x, w, h); e = { c, pad, s }; cache.set(key, e);
  if (cache.size > 150) cache.delete(cache.keys().next().value); return e;
}
export function blit(ctx, e, x, y) { ctx.drawImage(e.c, x - e.pad, y - e.pad, e.c.width / e.s, e.c.height / e.s); }
// blit around a centre with scale/rotation
export function stamp(ctx, e, cx, cy, w, h, sc = 1, rot = 0, al = 1) { if (al <= 0) return; ctx.save(); ctx.globalAlpha *= al; ctx.translate(cx, cy); if (rot) ctx.rotate(rot); if (sc !== 1) ctx.scale(sc, sc); blit(ctx, e, -w / 2, -h / 2); ctx.restore(); }

let fib = null;
function fibres() {
  if (fib) return fib; const c = makeCanvas(420, 420), x = c.getContext('2d'), r = rng(5);
  for (let i = 0; i < 900; i++) { const a = r() * 6.28, l = 8 + r() * 34, px = r() * 420, py = r() * 420, b = (r() - .5) * 14; x.strokeStyle = r() < .5 ? `rgba(255,255,255,${.05 + r() * .13})` : `rgba(60,30,10,${.03 + r() * .09})`; x.lineWidth = .5 + r() * .9; for (const ox of [0, -420]) for (const oy of [0, -420]) { x.beginPath(); x.moveTo(px + ox, py + oy); x.quadraticCurveTo(px + ox + Math.cos(a) * l / 2 + b, py + oy + Math.sin(a) * l / 2 - b, px + ox + Math.cos(a) * l, py + oy + Math.sin(a) * l); x.stroke(); } }
  for (let i = 0; i < 2600; i++) { x.fillStyle = r() < .5 ? 'rgba(255,255,255,.10)' : 'rgba(40,20,0,.07)'; x.fillRect(r() * 420, r() * 420, 1.3, 1.3); }
  return fib = c;
}
// uneven knife cut; shape: 'sheet' | 'tag' (notched left, pointed right) | 'torn' (ragged bottom) | 'strip' (both ends torn)
function cut(x, w, h, shape, seed) {
  const r = rng(seed), P = [], j = a => (r() - .5) * a, c = Math.min(12, h * .16);
  const edge = (x0, y0, x1, y1, torn) => { const L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(L / (torn ? 7 : 95))), nx = -(y1 - y0) / L, ny = (x1 - x0) / L; let o = 0; for (let i = 0; i < n; i++) { const t = (i + (i ? j(.5) : 0)) / n; o = torn ? o * .6 + j(7) : j(2.6); P.push([x0 + (x1 - x0) * t + nx * o, y0 + (y1 - y0) * t + ny * o]); } };
  if (shape === 'tag') { edge(c, 0, w - h * .3, 0); edge(w - h * .3, 0, w, h / 2); edge(w, h / 2, w - h * .3, h); edge(w - h * .3, h, c, h); edge(c, h, 0, h - c); edge(0, h - c, 0, h * .66); P.push([h * .13, h / 2]); edge(0, h * .34, 0, c); }
  else { const t = shape === 'strip'; edge(t ? 4 : c, 0, w - (t ? 4 : c), 0); P.push([w, t ? 0 : c]); edge(w, t ? 0 : c, w, h - (t ? 0 : c), t); edge(w - (t ? 4 : c), h, t ? 4 : c, h, shape === 'torn'); P.push([0, h - (t ? 0 : c)]); edge(0, h - (t ? 0 : c), 0, t ? 0 : c, t); }
  x.beginPath(); P.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath();
}
const TONE = { paper: ['#fff3d6', '#f1dfb9', '#d9bd8c', '#a9834f', 'rgba(255,255,255,.95)'], red: ['#ee6148', '#d8432f', '#ab2a1f', '#6d1713', 'rgba(255,190,150,.85)'], ink: ['#2b3557', '#1b2341', '#121830', '#090c1b', 'rgba(150,175,235,.5)'], gold: ['#ffdc8a', '#f0b850', '#c98a2e', '#86561b', 'rgba(255,250,220,.95)'], dull: ['#8e8a86', '#77736f', '#5f5b58', '#3c3a3b', 'rgba(220,215,205,.4)'] };
export function paperSprite(w, h, { tone = 'paper', shape = 'sheet', seed = 1, back = true, thread = false } = {}) {
  return sprite(`p${w}x${h}${tone}${shape}${seed}${back}${thread}`, w, h, 34, x => {
    const T = TONE[tone], sd = seed * 977 + w * 3 + h;
    x.save(); x.shadowColor = 'rgba(4,6,18,.62)'; x.shadowBlur = 22 * K.s; x.shadowOffsetY = 9 * K.s; x.fillStyle = T[3];
    if (back) { x.save(); x.translate(5, 7); x.rotate(.004); cut(x, w, h, shape, sd + 5); x.fill(); x.restore(); x.shadowBlur = 7 * K.s; x.shadowOffsetY = 4 * K.s; }
    cut(x, w, h, shape, sd); x.fillStyle = T[1]; x.fill(); x.restore();
    x.save(); cut(x, w, h, shape, sd); x.clip();
    const g = x.createLinearGradient(0, 0, w * .35, h * 1.05); g.addColorStop(0, T[0]); g.addColorStop(.45, T[1]); g.addColorStop(1, T[2]); x.fillStyle = g; x.fillRect(-9, -9, w + 18, h + 18);
    const r = rng(sd); for (let i = 0; i < 7; i++) { const px = r() * w, py = r() * h, R = 60 + r() * 220, q = x.createRadialGradient(px, py, 0, px, py, R); q.addColorStop(0, i & 1 ? 'rgba(255,235,190,.10)' : 'rgba(40,16,0,.07)'); q.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = q; x.fillRect(px - R, py - R, R * 2, R * 2); }
    x.globalAlpha = tone === 'ink' ? .55 : 1; for (let a = 0; a < w; a += 420) for (let b = 0; b < h; b += 420) x.drawImage(fibres(), a, b); x.globalAlpha = 1;
    x.lineJoin = 'round'; x.save(); x.translate(-1.6, -2); cut(x, w, h, shape, sd); x.strokeStyle = 'rgba(40,12,0,.32)'; x.lineWidth = 3; x.stroke(); x.restore();
    x.save(); x.translate(1, 1.2); cut(x, w, h, shape, sd); x.strokeStyle = T[4]; x.lineWidth = 2.2; x.stroke(); x.restore(); x.restore();
    if (thread) { x.save(); x.strokeStyle = tone === 'paper' ? 'rgba(178,120,40,.75)' : 'rgba(240,184,80,.8)'; x.lineWidth = 1.8; const m = 13; x.strokeRect(m, m, w - m * 2, h - m * 2); x.fillStyle = x.strokeStyle; for (const [a, b] of [[m, m], [w - m, m], [m, h - m], [w - m, h - m]]) { x.save(); x.translate(a, b); x.rotate(.785); x.fillRect(-5, -5, 10, 10); x.restore(); } x.restore(); }
  });
}
export function paper(ctx, x, y, w, h, o = {}) { blit(ctx, paperSprite(Math.round(w), Math.round(h), o), x, y); }

// soft round glow
export function glow(ctx, x, y, r, col, a = 1) {
  if (a <= 0) return; const e = sprite('gl' + col, 128, 128, 0, c => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, col); g.addColorStop(.35, col + '88'); g.addColorStop(1, col + '00'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
  ctx.save(); ctx.globalAlpha *= Math.min(1, a); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(e.c, x - r, y - r, r * 2, r * 2); ctx.restore();
}
export function brush(ctx, x, y, w, h, col, seed = 1, al = 1) { // dry brush stroke
  const e = sprite(`br${w}x${h}${col}${seed}`, w, h, 8, c => { const r = rng(seed * 71 + w); c.lineCap = 'round'; for (let i = 0; i < 46; i++) { const t = i / 45, yy = h * (.08 + .84 * t), d = Math.abs(t - .5) * 2, a = r() * w * .06 * (.4 + d), b = w - r() * w * (.06 + .16 * d); c.strokeStyle = col; c.globalAlpha = .45 + r() * .5; c.lineWidth = h / 30 * (1 + r() * 1.6); c.beginPath(); c.moveTo(a, yy + (r() - .5) * 3); c.bezierCurveTo(w * .3, yy - h * .12 + (r() - .5) * 4, w * .7, yy + h * .1 + (r() - .5) * 4, b, yy + (r() - .5) * 5); c.stroke(); } });
  ctx.save(); ctx.globalAlpha *= al; blit(ctx, e, x, y); ctx.restore();
}
export function seal(ctx, cx, cy, size, str, { rot = -.06, sc = 1, al = 1, tone = C.red } = {}) { // carved stamp, 1, 2 or 4 characters
  const n = [...str], e = sprite(`se${size}${str}${tone}`, size, size, 6, c => {
    const r = rng(hs(str)); c.fillStyle = tone; c.beginPath(); for (let i = 0; i < 36; i++) { const a = i / 36 * 6.283, q = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), R = size / 2 / q ** .86 - r() * 2.4; c.lineTo(size / 2 + Math.cos(a) * R, size / 2 + Math.sin(a) * R); } c.closePath(); c.fill();
    c.strokeStyle = C.cream; c.globalAlpha = .9; c.lineWidth = Math.max(2, size * .03); c.strokeRect(size * .09, size * .09, size * .82, size * .82); c.globalAlpha = 1; c.fillStyle = C.cream; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    const g = n.length === 1 ? [[.5, .5, .66]] : n.length === 2 ? [[.5, .3, .37], [.5, .7, .37]] : [[.7, .3, .37], [.7, .7, .37], [.3, .3, .37], [.3, .7, .37]];
    n.forEach((q, i) => { const [a, b, s] = g[i]; c.font = `700 ${size * s}px ${FONT}`; c.fillText(q, size * a, size * (b + s * .36)); });
    c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < size * 1.6; i++) { c.globalAlpha = .25 + r() * .5; c.fillRect(r() * size, r() * size, 1 + r() * 2, 1 + r() * 1.4); }
  });
  stamp(ctx, e, cx, cy, size, size, sc, rot, al);
}
export function flame(ctx, x, y, h, on, t = 0) { // one 燈火
  const w = h * .8, e = sprite(`fl${h}${on}`, w, h, 8, c => {
    const p = k => { c.beginPath(); c.moveTo(w / 2, h * (1 - k)); c.bezierCurveTo(w * .62, h * .3, w * (.5 + .52 * k), h * .5, w * (.5 + .4 * k), h * .76); c.bezierCurveTo(w * (.5 + .3 * k), h * 1.02, w * (.5 - .3 * k), h * 1.02, w * (.5 - .4 * k), h * .76); c.bezierCurveTo(w * (.5 - .5 * k), h * .5, w * .4, h * .42, w / 2, h * (1 - k)); };
    if (on) { c.shadowColor = '#ff8a2c'; c.shadowBlur = 9 * K.s; const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ff6a2c'); g.addColorStop(1, '#ffb03a'); p(1); c.fillStyle = g; c.fill(); c.shadowBlur = 0; p(.58); c.fillStyle = '#fff0b8'; c.fill(); }
    else { p(.94); c.fillStyle = 'rgba(8,10,24,.55)'; c.fill(); c.strokeStyle = 'rgba(200,190,170,.45)'; c.lineWidth = 2; c.stroke(); }
  });
  const k = on ? 1 + Math.sin(t * 9 + x) * .05 : 1; ctx.save(); ctx.translate(x, y + h / 2); ctx.scale(1, k); blit(ctx, e, -w / 2, -h); ctx.restore();
}
export function shardIcon(ctx, x, y, r) { const e = sprite('sh' + r, r * 2, r * 2, 10, c => { c.shadowColor = '#ffe9a0'; c.shadowBlur = 10 * K.s; c.fillStyle = '#fff0bd'; c.beginPath(); c.arc(r, r, r * .92, -1.9, 1.9, false); c.quadraticCurveTo(r * 1.25, r, r * .7, r * .12); c.fill(); }); blit(ctx, e, x - r, y - r); }
export function lampIcon(ctx, x, y, h, on) { const w = h * .72, e = sprite(`li${h}${on}`, w, h, 10, c => { c.fillStyle = '#2a1a18'; c.fillRect(w * .32, 0, w * .36, h * .1); c.fillRect(w * .32, h * .82, w * .36, h * .07); if (on) { c.shadowColor = '#ff8a3c'; c.shadowBlur = 12 * K.s; } const g = c.createRadialGradient(w / 2, h * .5, 1, w / 2, h * .46, w * .6); g.addColorStop(0, on ? '#fff0b0' : '#5a5f78'); g.addColorStop(1, on ? '#e4502e' : '#2a3150'); c.fillStyle = g; c.beginPath(); c.ellipse(w / 2, h * .46, w * .5, h * .37, 0, 0, 6.3); c.fill(); c.shadowBlur = 0; c.strokeStyle = 'rgba(40,10,10,.45)'; c.lineWidth = 1.4; for (const k of [.16, .33]) { c.beginPath(); c.ellipse(w / 2, h * .46, w * k, h * .37, 0, 0, 6.3); c.stroke(); } c.strokeStyle = C.gold; c.beginPath(); c.moveTo(w / 2, h * .88); c.lineTo(w / 2, h); c.stroke(); }); blit(ctx, e, x - w / 2, y - h / 2); }
export function yarn(ctx, x, y, r, rot) { const e = sprite('yarn', 120, 120, 8, c => { const g = c.createRadialGradient(44, 38, 4, 60, 60, 62); g.addColorStop(0, '#ff9a78'); g.addColorStop(.6, '#d8432f'); g.addColorStop(1, '#7d1c18'); c.fillStyle = g; c.beginPath(); c.arc(60, 60, 58, 0, 6.3); c.fill(); c.clip(); c.lineWidth = 3; for (let i = 0; i < 26; i++) { c.strokeStyle = i % 2 ? 'rgba(255,205,170,.5)' : 'rgba(90,12,12,.45)'; c.save(); c.translate(60, 60); c.rotate([0, 1.1, 2.3][i % 3]); c.beginPath(); c.ellipse(0, -70 + i * 5.2, 74, 26, 0, 0, 3.2); c.stroke(); c.restore(); } }); ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.drawImage(e.c, -r * 1.13, -r * 1.13, r * 2.26, r * 2.26); ctx.restore(); }
export function thread(ctx, x0, y0, x1, y1, { sag = 14, t = 0, w = 2.4, col = C.gold, al = 1 } = {}) { ctx.save(); ctx.lineCap = 'round'; ctx.globalAlpha *= al; const mx = (x0 + x1) / 2, my = (y0 + y1) / 2 + sag + Math.sin(t * 1.7) * 4; ctx.strokeStyle = col; for (const [lw, a] of [[w * 4.5, .16], [w, 1]]) { ctx.lineWidth = lw; ctx.globalAlpha = al * a; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke(); } ctx.restore(); }
export function arrow(ctx, cx, cy, s, dir, col) { ctx.save(); ctx.translate(cx, cy); ctx.scale(dir, 1); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-s * .42, -s * .62); ctx.quadraticCurveTo(s * .1, -s * .2, s * .56, 0); ctx.quadraticCurveTo(s * .1, s * .2, -s * .42, s * .62); ctx.quadraticCurveTo(-s * .12, 0, -s * .42, -s * .62); ctx.fill(); ctx.restore(); }

// ---------- text (y is the vertical centre of the line)
let mctx = null; const mc = () => mctx ||= makeCanvas(8, 8).getContext('2d');
const wcache = new Map();
export const font = (size, weight = 700, fam = FONT) => `${weight} ${size}px ${fam}`;
export function measure(s, size, weight = 700, fam) { const k = size + '|' + weight + (fam || '') + s; let w = wcache.get(k); if (w === undefined) { if (wcache.size > 4000) wcache.clear(); const c = mc(); c.font = font(size, weight, fam); w = c.measureText(s).width; wcache.set(k, w); } return w; }
export function text(ctx, s, x, y, { size = 30, w = 700, col = C.ink, align = 'left', fam, shadow, max, al = 1 } = {}) {
  if (K.warn && (size < 30 || (max && measure(s, size, w, fam) > max + 1))) K.warn.set(s, `${size}px width ${Math.round(measure(s, size, w, fam))} > ${max}`);
  ctx.save(); ctx.globalAlpha *= al; ctx.font = font(size, w, fam); ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; const by = y + size * .36;
  if (shadow) { ctx.fillStyle = shadow === true ? 'rgba(5,8,22,.75)' : shadow; ctx.fillText(s, x + 1.5, by + 3); } ctx.fillStyle = col; ctx.fillText(s, x, by); ctx.restore();
}
const NOSTART = '，。、！？；：」』）〉》…—～·．,.!?;:)]%', NOEND = '「『（〈《([';
const lcache = new Map();
export function wrap(s, maxW, size, weight = 700) { // Chinese line breaking: closing marks never start a line, opening ones never end it
  const key = maxW + '|' + size + '|' + weight + s; let L = lcache.get(key); if (L) return L; if (lcache.size > 600) lcache.clear();
  const T = s.match(/[A-Za-z0-9.'’+-]+| |[^]/gu) || [], U = []; // unbreakable units
  for (const t of T) { const p = U[U.length - 1]; if (p !== undefined && (NOSTART.includes(t) || NOEND.includes(p[p.length - 1]) || (t === '—' && p.endsWith('—')))) U[U.length - 1] += t; else U.push(t); }
  L = []; let cur = ''; for (const u of U) { if (cur && measure(cur + u, size, weight) > maxW) { L.push(cur.trim()); cur = u === ' ' ? '' : u; } else cur += u; } if (cur) L.push(cur.trim());
  if (L.length === 2) { const k = Math.max(...[...'，。！？；'].map(q => L[0].lastIndexOf(q))) + 1; if (k > 2 && k < L[0].length && !'」』'.includes(L[0][k]) && measure(L[0].slice(k) + L[1], size, weight) <= maxW) { L = [L[0].slice(0, k), L[0].slice(k) + L[1]]; lcache.set(key, L); return L; } }
  if (L.length > 1 && [...L[L.length - 1]].length < 3) { const n = L.length; let k = L[n - 2].length - 1; while (k > 2 && (NOSTART.includes(L[n - 2][k]) || NOEND.includes(L[n - 2][k - 1]))) k--; if (k > 2) { L[n - 1] = L[n - 2].slice(k - 1) + L[n - 1]; L[n - 2] = L[n - 2].slice(0, k - 1); if (NOSTART.includes(L[n - 1][0]) || NOEND.includes(L[n - 2].slice(-1))) L = null; } }
  if (!L) { L = []; cur = ''; for (const u of U) { if (cur && measure(cur + u, size, weight) > maxW) { L.push(cur); cur = u; } else cur += u; } L.push(cur); }
  lcache.set(key, L); return L;
}
export function para(ctx, s, x, y, maxW, { size = 30, w = 400, lh = 1.36, col = C.ink, align = 'left', chars = 1e9, maxLines, al, shadow } = {}) { // y = top; returns height
  const L = wrap(s, maxW, size, w); if (K.warn && maxLines && L.length > maxLines) K.warn.set(s, `${L.length} lines > ${maxLines}`);
  let n = chars; L.forEach((l, i) => { if (n <= 0) return; const c = [...l], q = n >= c.length ? l : c.slice(0, n).join(''); n -= c.length; const ax = align === 'center' ? x + maxW / 2 - (n < 0 ? measure(l, size, w) / 2 : 0) : x; text(ctx, q, ax, y + size * lh * (i + .5), { size, w, col, align: align === 'center' && n >= 0 ? 'center' : 'left', al, shadow }); });
  return L.length * size * lh;
}
