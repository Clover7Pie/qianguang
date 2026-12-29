// Constants + movement/dash shared by host sim and client prediction.
export const W = 1600, H = 900, MARGIN = 40, PR = 34, BASE_REACH = 520, NEAR = 140;
export const SPEED = 430, CROSS_WIN = 0.5;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, k) => a + (b - a) * k;
export const DIFF = {
  easy:   { hp: 0.75, spd: 0.84, cnt: 0.75, bul: 0.7, revive: 1.6, extraHp: 1, inv: 1.9, tele: 1.25, rest: 1.3 },
  normal: { hp: 1,    spd: 1,    cnt: 1,    bul: 1,   revive: 2.2, extraHp: 0, inv: 1.4, tele: 1,    rest: 1 },
  hard:   { hp: 1.3,  spd: 1.2,  cnt: 1.3,  bul: 1.4, revive: 2.9, extraHp: 0, inv: 1.15, tele: 0.88, rest: 0.72 },
};
export function up(p, id) { let n = 0; for (let i = 0; i < p.ups.length; i++) if (p.ups[i] === id) n++; return n; }
const bonus = p => (p.char === 'crane' ? 90 : 0) + 105 * up(p, 'long');
export const reachOf = (p, q) => BASE_REACH + bonus(p) + bonus(q);
export const cdTime = p => 1.6 * (p.char === 'koi' ? 0.7 : 1) * Math.pow(0.72, up(p, 'spring'));
export const strAt = (d, reach) => (d >= reach ? 0 : d <= NEAR ? 1 : 1 - 0.85 * (d - NEAR) / (reach - NEAR));
export function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy;
  const k = l > 0 ? clamp(((px - x1) * dx + (py - y1) * dy) / l, 0, 1) : 0;
  return Math.hypot(px - x1 - dx * k, py - y1 - dy * k);
}
export function segHit(ax, ay, bx, by, cx, cy, dx, dy) { // intersection point or null
  const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy, den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-6) return null;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: ax + rx * t, y: ay + ry * t } : null;
}
export function dashTarget(p, mx, my, state) { // partner slot or -1
  const len = Math.hypot(mx, my); let best = -1, bs = -1e9;
  for (const q of state.players) {
    if (q.slot === p.slot) continue;
    const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1;
    if (d > reachOf(p, q)) continue;
    if (state.threads.some(t => t.cut > 0 && ((t.a === p.slot && t.b === q.slot) || (t.b === p.slot && t.a === q.slot)))) continue;
    const c = len > 0.2 ? (dx * mx + dy * my) / d / len : 0;
    if (len > 0.2 && c < 0.1) continue;
    const s = len > 0.2 ? c - d * 0.00025 : -d;
    if (s > bs) { bs = s; best = q.slot; }
  }
  return best;
}
function beginDash(p, mx, my, state) {
  const to = dashTarget(p, mx, my, state); let x1, y1;
  if (to >= 0) {
    const q = state.players.find(o => o.slot === to), d = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    x1 = q.x + (q.x - p.x) / d * 130; y1 = q.y + (q.y - p.y) / d * 130;
  } else {
    const l = Math.hypot(mx, my), ux = l > 0.2 ? mx / l : p.face, uy = l > 0.2 ? my / l : 0;
    x1 = p.x + ux * 190; y1 = p.y + uy * 190;
  }
  x1 = clamp(x1, MARGIN, W - MARGIN); y1 = clamp(y1, MARGIN, H - MARGIN);
  const T = clamp(Math.hypot(x1 - p.x, y1 - p.y) / 2300, 0.15, 0.3);
  p._d = { x0: p.x, y0: p.y, x1, y1, t: 0, T, to }; p.dash = 1; p.cd = 1;
  return p._d;
}
// Moves ONE lantern a step. Returns the dash object on the frame a dash starts, else null.
// input {mx,my,dash}: dash acts on its rising edge (buffered 0.16 s).
export function stepLocal(p, input, dt, state) {
  let mx = input && +input.mx || 0, my = input && +input.my || 0; const l = Math.hypot(mx, my);
  if (l > 1) { mx /= l; my /= l; }
  if (p._buf === undefined) { p._buf = 0; p._pd = false; }
  const want = !!(input && input.dash); if (want && !p._pd) p._buf = 0.16; p._pd = want;
  p.cd = Math.max(0, p.cd - dt / cdTime(p));
  const w = state.wind || { x: 0, y: 0 };
  if (p.down) {
    p._d = null; p.dash = 0; p._buf = 0;
    p.vx *= 0.96; p.vy = lerp(p.vy, 16, 0.04);
    p.x = clamp(p.x + (p.vx + w.x * 0.3) * dt, 120, W - 120); p.y = clamp(p.y + p.vy * dt, 100, H - 130);
    return null;
  }
  let started = null;
  if (p._buf > 0) { p._buf -= dt; if (p.cd <= 0 && !p._d) { started = beginDash(p, mx, my, state); p._buf = 0; } }
  if (p._d) {
    const d = p._d; d.t += dt; const k = Math.min(1, d.t / d.T), e = 1 - Math.pow(1 - k, 1.5), ox = p.x, oy = p.y;
    p.x = lerp(d.x0, d.x1, e); p.y = lerp(d.y0, d.y1, e);
    p.vx = (p.x - ox) / dt; p.vy = (p.y - oy) / dt; p.dash = 1 - k;
    if (Math.abs(p.vx) > 30) p.face = p.vx > 0 ? 1 : -1;
    if (k >= 1) {
      const L = Math.hypot(d.x1 - d.x0, d.y1 - d.y0) || 1;
      p.vx = (d.x1 - d.x0) / L * 460; p.vy = (d.y1 - d.y0) / L * 460; p.dash = 0; p._d = null;
    }
    return started;
  }
  const a = 1 - Math.exp(-dt * (l > 0.05 ? 9 : 4));
  p.vx += (mx * SPEED - p.vx) * a; p.vy += (my * SPEED - p.vy) * a;
  p.x += (p.vx + w.x) * dt; p.y += (p.vy + w.y) * dt;
  if (p.x < MARGIN) { p.x = MARGIN; p.vx = Math.max(0, p.vx); } if (p.x > W - MARGIN) { p.x = W - MARGIN; p.vx = Math.min(0, p.vx); }
  if (p.y < MARGIN) { p.y = MARGIN; p.vy = Math.max(0, p.vy); } if (p.y > H - MARGIN) { p.y = H - MARGIN; p.vy = Math.min(0, p.vy); }
  if (mx > 0.25) p.face = 1; else if (mx < -0.25) p.face = -1;
  return null;
}
