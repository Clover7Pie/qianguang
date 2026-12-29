// The whole world frame: backdrop → actors → foreground → light map → glows → grain.
import { makeCanvas } from '../platform.js';
import { scene, glowSprite } from './scene.js';
import { fx, drawThread, colOf, mixHex } from './fx.js';
import { createRig } from './lanterns.js';
import { drawEnemy, drawLamp, drawShard, drawBullet } from './enemies.js';
import { drawBoss } from './boss.js';
const { sin, min, max } = Math, IDS = ['s1', 's2', 's3', 'boss'];
const AMB = { title: [.97, .94, .98], s1: [.86, .86, .95], s2: [.8, .86, .86], s3: [.76, .74, .9], boss: [.78, .8, .92], ending: [1, .98, .95] }, DK = [.06, .07, .14];
let LM = null, lx, Lq = .25, Q = 1, vig = null; const rigs = [null, null, null, null];
export function setQuality(q) { Q = q == 'low' ? .35 : q == 'mid' ? .65 : 1; Lq = q == 'low' ? .125 : q == 'mid' ? .18 : .25; LM = null; scene.setQuality(Q); fx.setQuality(Q); }
export const resetRigs = () => { rigs.fill(null); };
const flick = (t, i) => .93 + .05 * sin(t * 9.3 + i * 2.1) + .04 * sin(t * 17.7 + i * 5.3);
function light(x, y, r, col, a = 1, ry = r) { if (a <= .01) return; lx.globalAlpha = min(1, a); lx.drawImage(glowSprite(mixHex(col, '#fff2dc', .45)), x - r, y - ry, r * 2, ry * 2); }
export function lightPass(ctx, view, dark, time, lights) { // lights(fn) paints via light(x,y,r,col,a)
  const w = Math.ceil(view.w * Lq), h = Math.ceil(900 * Lq); if (!LM || LM.width != w || LM.height != h) { LM = makeCanvas(w, h); lx = LM.getContext('2d'); }
  const A = AMB[scene.id] || AMB.s1, k = Math.pow(min(1, max(0, dark)), .75), f = scene.flashV * .55, c = A.map((v, i) => Math.round(255 * min(1, v + (DK[i] - v) * k + f)));
  lx.setTransform(1, 0, 0, 1, 0, 0); lx.globalCompositeOperation = 'copy'; lx.globalAlpha = 1; lx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; lx.fillRect(0, 0, w, h); lx.globalCompositeOperation = 'lighter'; lx.setTransform(Lq, 0, 0, Lq, -view.x * Lq, 0); lights(light);
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = true; ctx.drawImage(LM, view.x, 0, w / Lq, h / Lq); ctx.restore();
}
export function drawVignette(ctx, view) { // vignette + paper grain, cached at device resolution
  const m = ctx.getTransform(), w = Math.round(view.w * m.a), h = Math.round(900 * m.d), e = scene.id == 'ending' ? .35 : 1, key = w + 'x' + h + e + Q;
  if (!vig || vig.key != key) { const s = makeCanvas(256, 128), x = s.getContext('2d'), I = x.createImageData(256, 128); for (let j = 0; j < 128; j++) for (let i = 0; i < 256; i++) { const u = (i - 127.5) / 128, v = (j - 63.5) / 64, d = Math.pow(Math.pow(Math.abs(u), 2.6) + Math.pow(Math.abs(v), 2.6) * .8, 1 / 2.6), a = max(0, d - .62) / .55, p = (j * 256 + i) * 4; I.data[p] = 6; I.data[p + 1] = 8; I.data[p + 2] = 24; I.data[p + 3] = 150 * e * min(1, a * a) + (Math.random() - .5) * 2; } x.putImageData(I, 0, 0);
    const o = makeCanvas(w, h), y = o.getContext('2d'); y.imageSmoothingEnabled = true; y.drawImage(s, 0, 0, w, h); if (Q >= .6) { const c = makeCanvas(256, 256), g = c.getContext('2d'), G = g.createImageData(256, 256); for (let i = 0; i < 65536; i++) { const v = Math.random(), li = v > .5; G.data[i * 4] = G.data[i * 4 + 1] = G.data[i * 4 + 2] = li ? 255 : 0; G.data[i * 4 + 3] = Math.pow(Math.abs(v - .5) * 2, 3) * (li ? 10 : 13); } g.putImageData(G, 0, 0); y.fillStyle = y.createPattern(c, 'repeat'); y.fillRect(0, 0, w, h); } vig = { key, o }; }
  ctx.save(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.setTransform(1, 0, 0, 1, Math.round(m.e + view.x * m.a), Math.round(m.f)); ctx.drawImage(vig.o, 0, 0); ctx.restore();
}
let halo = null; // rim halo: keeps ink creatures and unlit lamps readable in the dark
function rim(ctx, x, y, r, a) { if (a <= .02) return; if (!halo) { halo = makeCanvas(128, 128); const h = halo.getContext('2d'), g = h.createRadialGradient(64, 64, 14, 64, 64, 64); g.addColorStop(0, 'rgba(150,160,255,.10)'); g.addColorStop(.42, 'rgba(150,165,255,.62)'); g.addColorStop(.62, 'rgba(130,140,255,.24)'); g.addColorStop(1, 'rgba(120,120,255,0)'); h.fillStyle = g; h.fillRect(0, 0, 128, 128); } ctx.globalAlpha = min(1, a); ctx.drawImage(halo, x - r, y - r, r * 2, r * 2); }
const glow = (ctx, col, x, y, r, a) => { if (a <= .005) return; ctx.globalAlpha = min(1, a); ctx.drawImage(glowSprite(col), x - r, y - r, r * 2, r * 2); };
export function drawWorld(ctx, view, state, time, dt = 1 / 60) {
  const id = IDS[state.stage]; if (id) scene.set(id); const pl = state.players || [], th = state.threads || [], en = state.enemies || [], lamps = state.lamps || [], bu = state.bullets || [], sh = state.shards || [], env = { scroll: state.scroll || 0, time, dark: state.dark || 0, rain: state.rain || 0, wind: state.wind || null }, B = state.boss;
  fx.track(pl); fx.update(dt); const S = fx.shake(); ctx.save(); scene.back(ctx, view, env); ctx.translate(S.x, S.y);
  for (const l of lamps) drawLamp(ctx, l, time); for (const s of sh) drawShard(ctx, s, time); if (B) drawBoss(ctx, B, time); for (const e of en) drawEnemy(ctx, e, time);
  const by = [null, null, null, null]; for (const p of pl) { by[p.slot] = p; let r = rigs[p.slot]; if (!r || r._c != p.char) { r = rigs[p.slot] = createRig(p.char); r._c = p.char; } r.update(dt, p); if (!(p.inv > 0 && p.hurt <= 0 && p.dash <= 0 && !p.down && sin(time * 26) > .72)) r.draw(ctx, { lit: p.down ? .08 + .5 * (p.revive || 0) : 1, hurt: p.hurt || 0, dash: p.dash || 0, down: !!p.down, time }); }
  ctx.globalAlpha = 1; for (const b of bu) drawBullet(ctx, b, time); scene.front(ctx, view, env);
  lightPass(ctx, view, env.dark, time, L => {
    for (const p of pl) { const c = colOf(p.char); if (p.down) { L(p.x, p.y, 110, c, .2 + .4 * (p.revive || 0)); continue; } const f = flick(time, p.slot); L(p.x, p.y, 330 * f, c, .85); L(p.x, p.y, 150, '#ffe2b0', .5); }
    for (const l of lamps) { if (l.lit) L(l.x, l.y, 290 * flick(time, l.id || 0), '#ffbe62', .9); else { L(l.x, l.y, 105, '#b9c4ee', .5 * env.dark); if (l.p > 0) L(l.x, l.y, 60 + 130 * l.p, '#ffb050', .5 * l.p); } }
    for (const t of th) { const a = by[t.a], b = by[t.b]; if (!a || !b || t.cut > 0) continue; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), n = max(1, Math.round(d / 85)), ca = colOf(a.char), cb = colOf(b.char); for (let i = 1; i < n; i++) { const u = i / n; L(a.x + dx * u, a.y + dy * u + 18 * sin(Math.PI * u), 85 + 75 * t.str, u < .5 ? ca : cb, .16 + .34 * t.str); } }
    for (const s of sh) L(s.x, s.y, 85, '#fff0b8', .5); for (const b of bu) L(b.x, b.y, 46, b.k == 'ink' ? '#8a7ae0' : '#ffd0a0', .3); for (const l of fx.lights) L(l.x, l.y, l.r * (.7 + .3 * l.t / l.life), l.col, l.a * (1 - l.t / l.life)); for (const t of state.tele || []) L(t.x, t.y, 120, '#ff5a3a', .4 * t.p);
    for (const e of en) if (e.type == 'whale') { const k = e.lit || 0; L(e.x, e.y, 520, '#ffe2a0', .2 + .7 * k, 260); } else if (e.type == 'mothqueen' || e.type == 'crab') L(e.x, e.y, 260, '#c9b8ff', .35); else L(e.x, e.y, (e.r || 30) * 2.6 + 20, '#c3ccff', .34 + .5 * env.dark);
    if (scene.id == 'boss') { const m = 1 - .55 * env.dark; L(1390, 560, 640, '#ffe7ac', .75 * m); if (B) L(B.x || 1190, B.y || 400, 380, '#b8c4ff', .3 * m); }
  });
  ctx.globalCompositeOperation = 'lighter';
  for (const l of lamps) if (l.lit) { glow(ctx, '#ffae4a', l.x, l.y, 150 * flick(time, l.id || 0), .42); glow(ctx, '#fff0c4', l.x, l.y, 44, .4); }
  { const k = .10 + .42 * env.dark; for (const e of en) if (e.type != 'whale' && e.st != 'die') rim(ctx, e.x, e.y, (e.r || 30) * 1.9 + 12, k); for (const l of lamps) if (!l.lit) glow(ctx, '#ff8a4a', l.x, l.y, 40 + 6 * sin(time * 4 + l.id), .10 + .5 * env.dark); }
  for (const p of pl) if (!p.down) { const c = colOf(p.char), f = flick(time, p.slot); glow(ctx, c, p.x, p.y, 200 * f, .17); glow(ctx, '#ffe9bc', p.x, p.y, 70 * f, .08); }
  for (const s of sh) glow(ctx, '#ffeaa0', s.x, s.y, 44, .5 + .2 * sin(time * 5 + s.x)); for (const b of bu) glow(ctx, b.k == 'ink' ? '#7a68e0' : '#ffcf9a', b.x, b.y, (b.r || 10) * 2.4, .34); if (scene.id == 'boss') glow(ctx, '#ffe6a8', 1390, 560, 420, .10 * (1 - env.dark * .6));
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  for (const t of th) { const a = by[t.a], b = by[t.b]; if (a && b) drawThread(ctx, a, b, t.str, t.cut, time + t.a * 1.7 + t.b * .9, colOf(a.char), colOf(b.char)); }
  if (state.tele && state.tele.length) fx.drawTele(ctx, state.tele, time); fx.draw(ctx, view); ctx.restore(); drawVignette(ctx, view);
}
