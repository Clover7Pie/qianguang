// Small ink creatures. Each update may push telegraphs and bullets through G.
import { clamp, segHit, W, H } from './shared.js';
export const HP = { moth: 11, snip: 34, cloud: 85, squid: 80, stone: 88 };
const st = (e, s) => { e.st = s; e.tt = 0; };
const to = (e, x, y, sp, k) => { const d = Math.hypot(x - e.x, y - e.y) || 1, s = Math.min(sp, d * 3); e.vx += ((x - e.x) / d * s - e.vx) * k; e.vy += ((y - e.y) / d * s - e.vy) * k; };
const go = (e, dt) => { e.x += e.vx * dt; e.y += e.vy * dt; };
export function fan(G, x, y, a, n, spread, sp, o = {}) {
  for (let i = 0; i < n; i++) { if (o.gap && o.gap(i)) continue; const q = n > 1 ? a - spread / 2 + spread * i / (n - 1) : a; G.bullet(o.k || 'ink', x, y, Math.cos(q) * sp, Math.sin(q) * sp, o.r || 11, o); }
}
const U = {
  moth(G, e, dt) {
    if (e.hold > 0) e.hold -= dt;
    else { const p = G.near(e.x, e.y, 0.8); if (p) { const d = Math.hypot(p.x - e.x, p.y - e.y) || 1, s = e.sp, k = (G.S.stage ? 1.35 : 1.05) * dt; e.vx += ((p.x - e.x) / d * s - e.vx) * k; e.vy += ((p.y - e.y) / d * s - e.vy) * k; } }
    const l = Math.hypot(e.vx, e.vy) || 1, w = Math.cos(e.life * 5.2 + e.ph) * 75;
    e.x += (e.vx - e.vy / l * w) * dt; e.y += (e.vy + e.vx / l * w) * dt; e.a = Math.atan2(e.vy, e.vx);
    if (e.life > 13) e.flee = true;
  },
  snip(G, e, dt) {
    if (e.st === 'move') {
      to(e, e.hx, e.hy, 620, 6 * dt); go(e, dt); e.a = Math.atan2(e.vy, e.vx);
      if (e.tt > 0.9) {
        const L = G.alive(); if (!L.length) return;
        let p = G.near(e.x, e.y, 0.6), x = p.x, y = p.y; const h = G.threads.filter(t => t.live);
        if (h.length && G.rnd() < 0.55) { const t = h[(G.rnd() * h.length) | 0]; x = (t.x1 + t.x2) / 2; y = (t.y1 + t.y2) / 2; }
        e.a = Math.atan2(y - e.y, x - e.x); e.vx = e.vy = 0; st(e, 'tele'); G.ev('tele', e.x, e.y, { type: 'snip' });
      }
    } else if (e.st === 'tele') {
      const T = 1.0 * G.D.tele; G.tele({ k: 'line', x: e.x, y: e.y, a: e.a, w: 46, r: 2000, p: Math.min(1, e.tt / T) });
      if (e.tt >= T) { const s = 1450 * G.D.spd; e.vx = Math.cos(e.a) * s; e.vy = Math.sin(e.a) * s; st(e, 'dash'); G.ev('dash', e.x, e.y, { type: 'snip' }); }
    } else if (e.st === 'dash') {
      const ox = e.x, oy = e.y; go(e, dt);
      for (const t of G.threads) if (t.live) { const h = segHit(ox, oy, e.x, e.y, t.x1, t.y1, t.x2, t.y2); if (h) G.cutThread(t, h.x, h.y); }
      if (e.x < 50 || e.x > W - 50 || e.y < 50 || e.y > H - 50) if (e.tt > 0.12) { e.x = clamp(e.x, 55, W - 55); e.y = clamp(e.y, 55, H - 55); e.vx = e.vy = 0; st(e, 'stun'); if (++e.n >= 3) e.last = true; }
    } else if (e.tt > 1.5 * G.D.rest) { if (e.last) e.flee = true; else { e.hx = clamp(e.x, 130, W - 130); e.hy = clamp(e.y + (G.rnd() - 0.5) * 300, 110, H - 110); st(e, 'move'); } }
  },
  cloud(G, e, dt) {
    const p = G.near(e.x, 450, 0.7), sp = (e.st === 'rain' ? 42 : 120) * G.D.spd;
    if (p) e.vx += (clamp((p.x + (G.nap(p) ? 0 : e.ox) - e.x) * 1.2, -sp, sp) - e.vx) * 2 * dt; e.vy = (e.hy + Math.sin(e.life * 1.1 + e.ph) * 14 - e.y) * 2; go(e, dt);
    if (e.st === 'move' && e.tt > 1.5 * G.D.rest && e.x < 1500) { st(e, 'tele'); G.ev('tele', e.x, e.y, { type: 'cloud' }); }
    else if (e.st === 'tele' && e.tt > 0.8 * G.D.tele) { st(e, 'rain'); G.ev('thunder', e.x, e.y, { type: 'cloud' }); }
    else if (e.st === 'rain') { for (const q of G.alive()) if (Math.abs(q.x - e.x) < 56 && q.y > e.y + 30) G.hurt(q); if (e.tt > 3.4) st(e, 'move'); }
    if (e.life > 17) e.flee = true;
  },
  squid(G, e, dt) {
    to(e, e.hx, e.hy + Math.sin(e.life * 0.9 + e.ph) * 110, 260, 3 * dt); go(e, dt); const p = G.near(e.x, e.y, 0.7); e.face = p && p.x > e.x ? 1 : -1;
    if (p) e.a = Math.atan2(p.y - e.y, p.x - e.x);
    if (e.st === 'move' && e.tt > 1.5 * G.D.rest && e.x < 1540) { st(e, 'tele'); G.ev('tele', e.x, e.y, { type: 'squid' }); }
    else if (e.st === 'tele' && e.tt > 0.65 * G.D.tele) { st(e, 'shoot'); e.n = 0; }
    else if (e.st === 'shoot') {
      if (e.tt >= e.n * 0.34) { const c = Math.max(2, Math.round((3 + (e.n & 1)) * G.D.bul)); fan(G, e.x - 20, e.y, e.a, c, 0.2 * c, (235 + e.n * 14) * G.D.spd); e.n++; G.ev('spark', e.x, e.y, { type: 'shoot' }); }
      if (e.n >= 3) st(e, 'move');
    }
    if (e.life > 19) e.flee = true;
  },
  stone(G, e, dt) {
    const p = G.near(e.x, e.y, 0.5), y = p ? p.y : 450; e.vx += (-78 * G.D.spd - e.vx) * dt * 2; e.vy += (clamp(y - e.y, -34, 34) - e.vy) * dt; go(e, dt); e.a += dt * 0.25;
    if (e.st === 'move' && e.tt > 3.4 * G.D.rest && e.x < 1450) { st(e, 'tele'); G.ev('tele', e.x, e.y, { type: 'stone' }); }
    else if (e.st === 'tele') { G.tele({ k: 'circle', x: e.x, y: e.y, r: 95, a: 0, w: 0, p: Math.min(1, e.tt / 0.9) }); if (e.tt > 0.9) { const n = Math.round(7 * G.D.bul), o = G.rnd() * 6; for (let i = 0; i < n; i++) fan(G, e.x, e.y, o + i / n * 6.283, 1, 0, 170 * G.D.spd, { r: 12 }); st(e, 'move'); G.ev('spark', e.x, e.y, { type: 'shoot' }); } }
    if (e.x < -90) e.gone = true;
  },
};
export function updateEnemy(G, e, dt) {
  e.tt += dt; e.life += dt; e.hit = Math.max(0, e.hit - dt * 5); e.hitCd -= dt;
  if (e.st === 'die') { if (e.tt > 0.6) e.gone = true; return; }
  if (e.flee) {
    if (e.st !== 'flee') st(e, 'flee'); const dx = e.type === 'squid' ? 1 : e.type === 'cloud' ? 0.3 : e.x > 1100 && e.type === 'snip' ? 1 : -1, dy = e.type === 'cloud' ? -1 : -0.15;
    e.vx += (dx * 520 - e.vx) * dt * 3; e.vy += (dy * 420 - e.vy) * dt * 3; go(e, dt); if (e.x < -120 || e.x > W + 160 || e.y < -140) e.gone = true; return;
  }
  U[e.type](G, e, dt);
  if (Math.abs(e.vx) > 20 && e.type !== 'squid') e.face = e.vx > 0 ? 1 : -1;
  if (e.type !== 'cloud' || e.y > 60) for (const p of G.alive()) if (Math.hypot(p.x - e.x, p.y - e.y) < e.r * 0.7 + 17) {
    if (G.hurt(p) && e.type === 'moth') { const d = Math.hypot(e.x - p.x, e.y - p.y) || 1; e.vx = (e.x - p.x) / d * 260; e.vy = (e.y - p.y) / d * 260; e.hold = 0.8; }
  }
}
