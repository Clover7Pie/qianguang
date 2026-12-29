// Bot lanterns: loose formation round a human, straddle what the human is near, dodge imperfectly.
import { clamp, segDist, W, H } from './shared.js';
// Avoidance vector from what a player can see. Works on public state only.
export function danger(S, x, y, reach = 1) {
  let ax = 0, ay = 0;
  const add = (dx, dy, w) => { const d = Math.hypot(dx, dy) || 1; ax += dx / d * w; ay += dy / d * w; };
  for (const b of S.bullets) {
    const rx = b.x - x, ry = b.y - y, v2 = b.vx * b.vx + b.vy * b.vy + 1, tc = clamp(-(rx * b.vx + ry * b.vy) / v2, 0, 0.8 * reach);
    const cx = rx + b.vx * tc, cy = ry + b.vy * tc, d = Math.hypot(cx, cy), R = b.r + 62;
    if (d < R) { if (d < 8) add(-b.vy, b.vx, 1.2); else add(-cx, -cy, 1.4 * (1 - d / R) + 0.4); }
  }
  for (const e of S.enemies) {
    if (e.type === 'whale' || e.st === 'flee' || e.st === 'happy') continue;
    if (e.type === 'cloud' && e.st !== 'move' && Math.abs(x - e.x) < e.r + 40 && y > e.y) add(x - e.x || 1, 0, 1.3);
    if (e.st === 'dash' || e.st === 'hug') {
      const l = Math.hypot(e.vx, e.vy) || 1, ux = e.vx / l, uy = e.vy / l, al = (x - e.x) * ux + (y - e.y) * uy, sd = (x - e.x) * -uy + (y - e.y) * ux;
      if (al > -40 && al < 900 && Math.abs(sd) < e.r + 60) add(-uy * (sd >= 0 ? 1 : -1), ux * (sd >= 0 ? 1 : -1), 1.6);
    }
    const d = Math.hypot(x - e.x, y - e.y), R = e.r + 34 + 46 * reach;
    if (d < R) add(x - e.x, y - e.y, 1.5 * (1 - d / R) + 0.3);
  }
  for (const t of S.tele) {
    if (t.k === 'line') {
      const ex = t.x + Math.cos(t.a) * t.r, ey = t.y + Math.sin(t.a) * t.r, R = t.w / 2 + 55;
      if (segDist(x, y, t.x, t.y, ex, ey) < R) { const s = (x - t.x) * -Math.sin(t.a) + (y - t.y) * Math.cos(t.a) >= 0 ? 1 : -1; add(-Math.sin(t.a) * s, Math.cos(t.a) * s, 1.4); }
    } else if (t.k === 'paw' || t.k === 'circle') { const d = Math.hypot(x - t.x, y - t.y); if (d < t.r + 50) add(x - t.x || 1, y - t.y || 1, 1.5); }
  }
  const m = Math.hypot(ax, ay); if (m > 0.01) { if (x < 90) ax += 0.5; if (x > W - 90) ax -= 0.5; if (y < 90) ay += 0.5; if (y > H - 90) ay -= 0.5; }
  return { x: ax, y: ay, m };
}
// Most interesting thing to burn/light near (x,y)
export function focusOf(S, x, y, maxD = 620, keepId = 0) {
  let best = null, bs = maxD;
  const see = (id, fx, fy, w, r) => { const s = Math.hypot(fx - x, fy - y) * w - (id === keepId ? 90 : 0); if (s < bs) { bs = s; best = { id, x: fx, y: fy, r }; } };
  if (S.boss) {
    const b = S.boss, un = b.phase === 3 && b.mood === 'scared';
    if (!un && b.mood !== 'sleep') {
      see(-1, b.x, b.y + 20, 0.55, 90);
      if (b.st !== 'idle') for (const [i, p] of [[-2, b.pawL], [-3, b.pawR]]) if (p.up < 0.05) see(i, p.x, p.y, 0.6, 60);
    }
  }
  for (const l of S.lamps) if (l.x < 1560 && l.x > 40 && (!l.lit || (S.boss && l.p < 0.55))) see(l.id, l.x, l.y, S.boss || S.enemies.some(e => e.type === 'whale') ? 0.6 : 0.95, 40);
  for (const e of S.enemies) {
    if (e.type === 'whale' || e.st === 'flee' || e.x > 1570 || e.x < 20 || e.y < 0 || e.y > 890) continue;
    see(e.id, e.x, e.y, e.type === 'stone' ? 1.5 : e.st === 'stun' ? 0.6 : e.type === 'mothqueen' || e.type === 'crab' ? 1.1 : 0.9, e.r);
  }
  return best;
}
export function botInput(G, p, dt) {
  const S = G.S, b = p._b || (p._b = { n: 0, tx: p.x, ty: p.y, ax: 0, ay: 0, am: 0, ix: 0, iy: 0, dash: 0, resp: -1, rest: 2, fid: 0 });
  b.rest -= dt; b.n -= dt; let dash = false, dmx = 0, dmy = 0;
  if (b.resp > 0) { b.resp -= dt; if (b.resp <= 0) { const h = S.players[b.rs]; if (h && !h.down && p.cd <= 0) { dash = true; dmx = h.x - p.x; dmy = h.y - p.y; b.rest = 3; } } }
  if (b.n <= 0) {
    b.n = 0.25 + G.rnd() * 0.15;
    const av = danger(S, p.x, p.y, 0.85); if (G.rnd() < 0.8) { b.ax = av.x; b.ay = av.y; b.am = Math.min(1, av.m); } else { b.am *= 0.5; }
    const hum = S.players.filter(q => !q.bot), live = hum.filter(q => !q.down), bots = S.players.filter(q => q.bot && !q.down);
    const downs = S.players.filter(q => q.down); let done = false;
    if (downs.length) {
      let bd = 1e9, pick = null;
      for (const q of downs) for (const o of bots) { const d = Math.hypot(o.x - q.x, o.y - q.y) - (q.bot ? 0 : 400); if (d < bd) { bd = d; pick = [o, q]; } }
      if (pick && pick[0] === p) { const q = pick[1], a = Math.atan2(p.y - q.y, p.x - q.x); b.tx = q.x + Math.cos(a) * 130; b.ty = q.y + Math.sin(a) * 130; done = true; }
    }
    if (!done) {
      const list = live.length ? live : hum.length ? hum : [bots[0] || p], me = Math.max(0, bots.indexOf(p)), h = list[me % list.length], role = (me / list.length) | 0;
      const f = focusOf(S, h.x, h.y, 560, b.fid); b.fid = f ? f.id : 0;
      const ang = f ? Math.atan2(f.y - h.y, f.x - h.x) : 0.35 * Math.sin(S.t * 0.4), wob = 26 * Math.sin(S.t * 0.8 + p.slot * 2);
      if (h === p) { b.tx = 500; b.ty = 450; }
      else if (role === 0 && f) { const d = Math.min(400, Math.hypot(f.x - h.x, f.y - h.y) + f.r + 95); b.tx = h.x + Math.cos(ang) * d; b.ty = h.y + Math.sin(ang) * d + wob; }
      else {
        const off = role === 0 ? 0 : (role === 1 ? 1 : -1) * (f ? 1.75 : 2.1), r = 225 + wob;
        b.tx = h.x + Math.cos(ang + off) * r; b.ty = h.y + Math.sin(ang + off) * r;
        if (b.ty < 80 || b.ty > H - 90) b.ty = h.y - Math.sin(ang + off) * r * 0.5; if (b.tx < 70) b.tx = h.x + 160;
      }
      if (b.rest <= 0 && p.cd <= 0 && b.am < 0.3) for (const q of S.players) { // useful dash
        if (q === p || q.down) continue; const d = Math.hypot(q.x - p.x, q.y - p.y); if (d > 480 || d < 120) continue;
        let v = 0; for (const e of S.enemies) if (e.type !== 'whale' && e.st !== 'flee' && segDist(e.x, e.y, p.x, p.y, q.x, q.y) < e.r + 20) v += e.type === 'stone' ? 2 : e.type === 'moth' ? 0.8 : 1;
        if (v >= 1.6 && G.rnd() < 0.5) { dash = true; dmx = q.x - p.x; dmy = q.y - p.y; b.rest = 4 + G.rnd() * 3; break; }
      }
    }
    b.tx = clamp(b.tx, 70, W - 70); b.ty = clamp(b.ty, 75, H - 80);
  }
  const dx = b.tx - p.x, dy = b.ty - p.y, d = Math.hypot(dx, dy), s = d < 16 ? 0 : Math.min(1, d / 130) * 0.94;
  let ix = d ? dx / d * s : 0, iy = d ? dy / d * s : 0; const m = Math.hypot(b.ax, b.ay) || 1, w = b.am;
  ix = ix * (1 - w * 0.85) + b.ax / m * w; iy = iy * (1 - w * 0.85) + b.ay / m * w;
  const k = 1 - Math.exp(-dt * 9); b.ix += (ix - b.ix) * k; b.iy += (iy - b.iy) * k;
  return dash ? { mx: dmx, my: dmy, dash: true } : { mx: b.ix, my: b.iy, dash: false };
}
