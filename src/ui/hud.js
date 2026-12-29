// In-play overlay: plates, counters, boss bar, talk bubbles, touch controls.
import { C, K, paper, text, para, glow, seal, flame, shardIcon, lampIcon, yarn, sprite, blit, clamp, ease, backOut, measure } from './kit.js';
import { CHARS } from '../shared/content.js';
export const NPC = { granny: '燈婆婆', mothqueen: '飛蛾太太', crab: '剪刀蟹裁縫', whale: '墨鯨', cat: '大黑貓' };
export const whoName = (w, cut) => CHARS[w]?.name || (w === 'cat' && cut === 'ending' ? '夜' : NPC[w]) || '';
export function portrait(app, ctx, who, cx, cy, size, mood, time) { if (ctx.__null) return; try { app.mods.portraits.drawPortrait(ctx, who, cx, cy, size, mood, time); } catch (e) { app.env.log?.(e); } }
export function face(app, ctx, who, cx, cy, size, mood = 'normal') { // cached small round portrait
  if (ctx.__null) return; const s = sprite('face' + who + size + mood, size, size, 4, c => { c.beginPath(); c.arc(size / 2, size / 2, size / 2, 0, 6.3); c.save(); c.clip(); const g = c.createRadialGradient(size / 2, size * .4, 2, size / 2, size / 2, size * .6); g.addColorStop(0, '#46527e'); g.addColorStop(1, '#151b33'); c.fillStyle = g; c.fillRect(0, 0, size, size); portrait(app, c, who, size / 2, size * .54, size * .98, mood, 1); c.restore(); c.strokeStyle = CHARS[who]?.color || C.gold; c.lineWidth = Math.max(2.5, size * .035); c.stroke(); }); blit(ctx, s, cx - size / 2, cy - size / 2);
}
const ring = (c, x, y, r, a, col, w) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * a); c.stroke(); };
function plate(app, c, x, y, p, seat, me, t) {
  const W = 292, H = 88; paper(c, x, y, W, H, { tone: 'ink', seed: p.slot + 3, thread: me, back: false }); const cx = x + 47, cy = y + 44, col = CHARS[p.char]?.color || C.gold;
  if (p.hurt > .05) glow(c, cx, cy, 90, '#ff4a2a', p.hurt);
  c.save(); if (p.down) c.globalAlpha *= .4; face(app, c, p.char, cx, cy, 66); c.restore();
  const cd = clamp(p.cd || 0); c.save(); ring(c, cx, cy, 38, 1, 'rgba(255,255,255,.13)', 5); ring(c, cx, cy, 38, 1 - cd, cd > 0 ? '#a9b4d6' : col, 5); c.restore();
  text(c, seat.name, x + 96, y + 27, { size: 30, col: me ? '#ffd98c' : C.paper, max: 186 });
  if (p.down) { const w = 178, r = clamp(p.revive || 0); c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(x + 96, y + 56, w, 12); c.fillStyle = C.gold; c.fillRect(x + 96, y + 56, w * r, 12); if (r > 0) glow(c, x + 96 + w * r, y + 62, 34, '#ffc24a', .9); }
  else { const n = Math.min(7, p.maxHp || 3), g = Math.min(32, 184 / n); for (let i = 0; i < n; i++) flame(c, x + 110 + i * g, y + 62, 30, i < p.hp, t); }
}
export function drawHud(app, c, V, ins) {
  const st = app.vs, f = app.flow, ui = app.ui, t = app.now / 1000, T = app.input.touch, L = V.x + ins.l + 16, R = V.x + V.w - ins.r - 16; if (!st) return;
  const top = 14 + ins.t, bot = 900 - ins.b - 14, P = st.players || [], me = P.find(p => p.slot === app.seat), rest = P.filter(p => p !== me), list = me ? [me, ...rest] : rest;
  const pos = T ? [[L, top], [R - 292, top], [L, top + 98], [R - 292, top + 98]] : [[L, top], [R - 292, top], [L, bot - 88], [R - 292, bot - 88]];
  const busy = (x, y, w, h) => P.some(q => !q.down && q.x > x - 30 && q.x < x + w + 30 && q.y > y - 34 && q.y < y + h + 34) || (st.enemies || []).some(q => q.x > x && q.x < x + w && q.y > y && q.y < y + h);
  list.forEach((p, i) => { const [x, y] = pos[i], k = 'pl' + i, F = app.fade ||= {}; F[k] = (F[k] ?? 1) + ((busy(x, y, 292, 88) ? .32 : 1) - (F[k] ?? 1)) * .15; c.save(); c.globalAlpha *= F[k]; plate(app, c, x, y, p, f.seats[p.slot], p === me, t); c.restore(); }); // plates fade while something is behind them
  // lamps lit and moon-shard bank
  const sc = st.score || {}, lx = 800 - 190; paper(c, lx, top, 288, 66, { tone: 'ink', seed: 9, back: false }); lampIcon(c, lx + 34, top + 34, 50, true); text(c, `${sc.lamps || 0}`, lx + 64, top + 34, { size: 34, col: C.cream });
  const bank = clamp(st.bank || 0); shardIcon(c, lx + 146, top + 33, 17); c.save(); c.lineCap = 'round'; c.lineWidth = 12; c.strokeStyle = 'rgba(255,255,255,.14)'; c.beginPath(); c.moveTo(lx + 176, top + 33); c.lineTo(lx + 262, top + 33); c.stroke(); if (bank > .01) { c.strokeStyle = '#ffeeb4'; c.beginPath(); c.moveTo(lx + 176, top + 33); c.lineTo(lx + 176 + 86 * bank, top + 33); c.stroke(); } c.restore();
  // pause
  const px = 800 + 108, b = ui.w('pause', px, top - 6, 90, 90, { snd: 'ui' }); if (b.hov > .02) glow(c, px + 45, top + 33, 70, '#ffb04a', b.hov * .5); paper(c, px + 8, top, 74, 66, { tone: 'ink', seed: 12, back: false }); c.fillStyle = C.paper; c.fillRect(px + 33, top + 19, 8, 28); c.fillRect(px + 49, top + 19, 8, 28); if (b.click) app.overlay = 'set';
  // how tired the cat is: a ball of yarn rolls out
  if (st.boss) {
    const k = clamp(st.boss.tired), x0 = 800 - 330, y = top + 74, w = 660; app.tired = (app.tired ?? k) + (k - (app.tired ?? k)) * .08; const q = app.tired; paper(c, x0, y, w, 72, { tone: 'ink', seed: 21, back: false, thread: true });
    text(c, '玩累度', x0 + 30, y + 37, { size: 34, col: C.paper }); const a = x0 + 158, len = w - 210, bx = a + len * q, r = 27 - q * 13;
    c.save(); c.lineCap = 'round'; c.strokeStyle = 'rgba(255,255,255,.10)'; c.lineWidth = 3; c.beginPath(); c.moveTo(a, y + 50); c.lineTo(a + len + 14, y + 50); c.stroke(); c.strokeStyle = '#ff7a58'; c.lineWidth = 5; c.beginPath(); c.moveTo(a, y + 46); for (let i = a; i < bx - 4; i += 9) c.lineTo(i, y + 42 + Math.sin(i * .09 + t) * 7 * Math.min(1, (bx - i) / 60)); c.lineTo(bx, y + 37 + r * .8); c.stroke(); c.restore(); yarn(c, bx, y + 37, r + (st.boss.hit ? st.boss.hit * 4 : 0), bx / 24);
  } else app.tired = undefined;
  if (T) touchCtl(app, c, V, ins, me, t); talk(app, c, t);
}
function touchCtl(app, c, V, ins, me, t) {
  const S = app.input.stick, bx = S ? S.bx : V.x + ins.l + 190, by = S ? S.by : 700; c.save(); c.globalAlpha = S ? .8 : .32; c.fillStyle = 'rgba(12,17,34,.45)'; c.beginPath(); c.arc(bx, by, 105, 0, 6.3); c.fill(); c.strokeStyle = C.paper; c.lineWidth = 3; c.setLineDash([14, 12]); c.stroke(); c.setLineDash([]); c.restore();
  const kx = S ? S.x : bx, ky = S ? S.y : by; glow(c, kx, ky, 90, '#ffb04a', S ? .5 : .15); lampIcon(c, kx, ky, 92, !!S);
  const x = V.x + V.w - ins.r - 160, y = 710, cd = clamp(me?.cd || 0), fresh = app.now - app.input.dashAt, pr = fresh < 180 ? 1 - fresh / 180 : 0; c.save(); c.translate(x, y); c.scale(1 - pr * .1, 1 - pr * .1); if (cd <= 0) glow(c, 0, 0, 170, '#ff9a4a', .35 + Math.sin(t * 4) * .08);
  const e = sprite('dash', 200, 200, 30, q => { q.shadowColor = 'rgba(4,6,18,.6)'; q.shadowBlur = 20 * K.s; q.shadowOffsetY = 8 * K.s; const g = q.createRadialGradient(80, 60, 10, 100, 100, 100); g.addColorStop(0, '#ee6a4e'); g.addColorStop(1, '#b52f22'); q.fillStyle = g; q.beginPath(); for (let i = 0; i < 40; i++) { const a = i / 40 * 6.283, r = 98 - (i * 37 % 7) * .5; q.lineTo(100 + Math.cos(a) * r, 100 + Math.sin(a) * r); } q.closePath(); q.fill(); q.shadowColor = 'transparent'; q.strokeStyle = 'rgba(255,220,180,.8)'; q.lineWidth = 2; q.beginPath(); q.arc(100, 100, 84, 0, 6.3); q.stroke(); });
  c.globalAlpha = cd > 0 ? .7 : .95; blit(c, e, -100, -100); text(c, '穿梭', 0, 0, { size: 52, col: C.cream, align: 'center' }); if (cd > 0) ring(c, 0, 0, 92, 1 - cd, C.gold, 9); c.restore();
}
function talk(app, c, t) {
  const b = app.bubbles[0]; if (!b) return; if (!b.at) { b.at = app.now; app.snd('type', { vol: .5 }); } const a = (app.now - b.at) / 1000, life = 2.6 + b.text.length * .11; if (a > life) { app.bubbles.shift(); return; }
  const k = backOut(a / .35), o = clamp((life - a) / .3), w = 790, h = 116, x = 800 - w / 2, y = 770 + (1 - k) * 60; c.save(); c.globalAlpha *= Math.min(o, clamp(a / .15)); paper(c, x, y, w, h, { shape: 'strip', seed: 4, back: false }); face(app, c, b.who, x + 72, y + h / 2 - 6, 124);
  const L = para(c, b.text, 0, -999, 600, { size: 34, w: 700, maxLines: 2 }); para(c, b.text, x + 152, y + h / 2 - L / 2, 600, { size: 34, w: 700, chars: Math.floor(a * 34) }); c.restore();
}
