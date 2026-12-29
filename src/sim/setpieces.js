// 飛蛾太太, 剪刀蟹裁縫, 墨鯨 and the cat 夜.
import { clamp, lerp, segDist, W, H } from './shared.js';
import { fan } from './enemies.js';
const st = (e, s) => { e.st = s; e.tt = 0; };
export const FACE = { x: 1190, y: 420, r: 185 };
const age = (e, dt) => { e.tt += dt; e.life += dt; e.hit = Math.max(0, e.hit - dt * 5); e.hitCd -= dt; };
const setHp = G => (G.D.hp < 1 ? 1.25 : G.D.hp > 1 ? 0.85 : 1), rst = G => Math.max(0.86, G.D.rest); // set pieces: tuned apart from small fry
export function startSet(G, kind) {
  G.set = { kind, t: 0, n: 0 };
  if (kind === 'queen') { const e = G.spawn('mothqueen', 1760, 330, { hp: 1040 * setHp(G) }); e.arm = 0.28; e.o = 0; e.ch = 0; G.set.e = e; }
  if (kind === 'crab') { const e = G.spawn('crab', 1800, 730, { hp: 960 * setHp(G) }); e.arm = 0.14; e.pat = 0; G.set.e = e; }
  if (kind === 'whale') {
    const e = G.spawn('whale', 2150, 620, { hp: 1 }); e.lit = 0; G.set.e = e; G.set.next = 3.5; G.set.wave = 0;
    G.set.lamps = [-390, -245, -95, 60, 215, 365].map((ox, i) => { const l = G.lamp(e.x + ox, 0, i % 4, { need: 8.5, whale: true }); l.ox = ox; l.oy = -175 - 60 * Math.cos(ox / 420 * 1.4) + (i & 1) * 26; return l; });
  }
  if (kind[0] === 'c' && kind[1] === 'a') startCat(G, +kind[3]);
}
export function updateSet(G, dt) { G.set.t += dt; ({ queen, crab, whale })[G.set.kind] ? ({ queen, crab, whale })[G.set.kind](G, G.set.e, dt) : cat(G, dt); }
const touch = (G, e, k = 0.72) => { for (const p of G.alive()) if (Math.hypot(p.x - e.x, p.y - e.y) < e.r * k + 20 && G.hurt(p)) { const d = Math.hypot(p.x - e.x, p.y - e.y) || 1; p.vx += (p.x - e.x) / d * 420; p.vy += (p.y - e.y) / d * 420; } };
function queen(G, e, dt) {
  age(e, dt); if (e.st === 'die') { if (e.tt > 1.4) e.gone = true; return; }
  const D = G.D, c = G.center(), rage = e.hp01 < 0.45;
  if (e.st === 'move') {
    e.o += dt * 0.75 * D.spd; const x = clamp(c.x + Math.cos(e.o) * 430, 130, W - 130), y = clamp(c.y + Math.sin(e.o) * 300, 210, H - 220), s = e.life < 2.5 ? 420 : 300 * D.spd;
    const d = Math.hypot(x - e.x, y - e.y) || 1; e.vx += ((x - e.x) / d * Math.min(s, d * 2) - e.vx) * 3 * dt; e.vy += ((y - e.y) / d * Math.min(s, d * 2) - e.vy) * 3 * dt; e.arm = 0.28;
    if (e.tt > 1.1 && !e.drop) { e.drop = 1; const n = Math.round((rage ? 5 : 3) * D.cnt); for (let i = 0; i < n; i++) { const a = i / n * 6.28; G.moth(e.x + Math.cos(a) * 70, e.y + Math.sin(a) * 70, Math.cos(a) * 150, Math.sin(a) * 150, 1); } G.ev('spark', e.x, e.y, { type: 'queen' }); }
    if (e.tt > 2.5 * rst(G) && e.life > 3) { e.drop = 0; e.ch = rage ? 2 : 1; aim(); }
  } else if (e.st === 'tele') {
    e.vx *= 0.9; e.vy *= 0.9; const T = (e.again ? 0.7 : 0.95) * D.tele; if (e.tt < T * 0.5 && e.tg && !e.tg.down) e.a = Math.atan2(e.tg.y - e.y, e.tg.x - e.x);
    G.tele({ k: 'line', x: e.x, y: e.y, a: e.a, w: 170, r: 780, p: Math.min(1, e.tt / T) });
    if (e.tt >= T) { st(e, 'hug'); G.ev('dash', e.x, e.y, { type: 'queen' }); }
  } else if (e.st === 'hug') {
    const s = 860 * D.spd * (e.tt < 0.65 ? 1 : 0.4); e.vx = Math.cos(e.a) * s; e.vy = Math.sin(e.a) * s;
    if (e.tt > 0.85) { if (--e.ch > 0) { e.again = 1; aim(); } else { e.again = 0; st(e, 'stun'); e.arm = 1; } }
  } else if (e.st === 'stun') { e.vx *= 0.93; e.vy = e.vy * 0.93 + 0.6; e.arm = 1; if (e.tt > 2.7 * rst(G)) st(e, 'move'); }
  function aim() { e.tg = G.pick(0.6); if (e.tg) e.a = Math.atan2(e.tg.y - e.y, e.tg.x - e.x); st(e, 'tele'); G.ev('tele', e.x, e.y, { type: 'queen' }); }
  e.x = clamp(e.x + e.vx * dt, e.life < 3 ? -200 : 100, e.life < 3 ? 1900 : W - 100); e.y = clamp(e.y + e.vy * dt, 190, H - 200); if (Math.abs(e.vx) > 40) e.face = e.vx > 0 ? 1 : -1;
  if (e.st !== 'stun') touch(G, e, e.st === 'hug' ? 0.8 : 0.6);
}
function crab(G, e, dt) {
  age(e, dt); if (e.st === 'die') { if (e.tt > 1.4) e.gone = true; return; }
  const D = G.D, rage = e.hp01 < 0.5; e.face = -1;
  if (e.st === 'move') {
    const x = 1210 + Math.sin(e.life * 0.7) * 230; e.vx = clamp((x - e.x) * 2, -330, 330); e.x += e.vx * dt; e.y = 735 + Math.abs(Math.sin(e.life * 6)) * -10; e.arm = 0.14;
    if (e.tt > 1.5 * rst(G) && e.life > 2.2) { e.pat++; if (e.pat % 3 === 0) { st(e, 'shoot'); e.n = 0; } else { e.zn = rage ? 2 : 1; aim(); } }
  } else if (e.st === 'tele') {
    const T = (e.again ? 0.95 : 1.2) * D.tele; for (const a of e.zs) G.tele({ k: 'line', x: e.x, y: e.y - 60, a, w: 150, r: 1700, p: Math.min(1, e.tt / T) });
    if (e.tt >= T) {
      st(e, 'snip'); const y0 = e.y - 60;
      for (const a of e.zs) {
        const ex = e.x + Math.cos(a) * 1700, ey = y0 + Math.sin(a) * 1700; G.ev('cut', e.x + Math.cos(a) * 420, y0 + Math.sin(a) * 420, { type: 'crab' });
        for (const p of G.alive()) if (segDist(p.x, p.y, e.x, y0, ex, ey) < 88) G.hurt(p);
        for (const t of G.threads) if (t.live) for (let k = 0; k <= 1; k += 0.1) { const x = lerp(t.x1, t.x2, k), y = lerp(t.y1, t.y2, k); if (segDist(x, y, e.x, y0, ex, ey) < 75) { G.cutThread(t, x, y); break; } }
      }
    }
  } else if (e.st === 'snip') { if (e.tt > 0.35) { if (--e.zn > 0) { e.again = 1; aim(); } else { e.again = 0; st(e, 'stun'); } } }
  else if (e.st === 'stun') { e.arm = 1; if (e.tt > 3 * rst(G)) st(e, 'move'); }
  else if (e.st === 'shoot') {
    if (e.tt > 0.5 + e.n * 0.55) { const p = G.pick(0.6), a = p ? Math.atan2(p.y - e.y + 60, p.x - e.x) : Math.PI; G.bullet('ink', e.x - 60, e.y - 90, Math.cos(a) * 620 * D.spd, Math.sin(a) * 620 * D.spd, 24, { v: 1, ax: -Math.cos(a) * 400, ay: -Math.sin(a) * 400, life: 3.4 }); G.ev('spark', e.x - 60, e.y - 90, { type: 'shoot' }); e.n++; }
    if (e.n >= (rage ? 3 : 2) * (D.bul > 1.2 ? 1.5 : 1)) { st(e, 'move'); if (G.S.enemies.length < 8) for (let i = 0; i < Math.round(3 * D.cnt); i++) G.moth(1680, 150 + i * 130, -190, 0, 1); }
  }
  function aim() { const p = G.pick(0.6) || { x: 500, y: 400 }, a = Math.atan2(p.y - e.y + 60, p.x - e.x); e.a = a; e.zs = rage && !e.again ? [a - 0.24, a + 0.24] : [a]; st(e, 'tele'); G.ev('tele', e.x, e.y, { type: 'crab' }); }
  if (e.st !== 'stun') touch(G, e, 0.7);
}
function whale(G, e, dt) {
  age(e, dt); const Z = G.set, D = G.D, hx = 860 + Math.sin(Z.t * 0.16) * 170; e.vx = clamp((hx - e.x) * 0.5, -230, 60); e.x += e.vx * dt; e.y = 655 + Math.sin(Z.t * 0.7) * 32; e.a = Math.sin(Z.t * 0.7) * 0.04;
  let n = 0; for (const l of Z.lamps) { l.x = e.x + l.ox; l.y = e.y + l.oy + Math.sin(Z.t * 0.7 + l.ox * 0.004) * 8; if (l.lit) n++; } e.lit = n / 6; e.hp01 = 1 - e.lit;
  if (n === 6) { if (e.st !== 'happy') { st(e, 'happy'); G.ev('lamp', e.x, e.y - 180, { type: 'whale', n: 6 }); Z.doneT = Z.t; G.fleeAll(); } if (Z.t - Z.doneT > 2.4) { Z.done = true; } return; }
  Z.next -= dt;
  if (e.st === 'spout') {
    const x = e.x - 170, y = e.y - 230; if (e.tt < 0.95) G.tele({ k: 'circle', x, y, r: 80, a: 0, w: 0, p: e.tt / 0.95 });
    else if (e.n < Math.round(4 * D.bul) && e.tt > 0.95 + e.n * 0.2) { const s = e.n++; for (const q of [-1, 1]) G.bullet('ink', x, y, q * (60 + s * 58) + (G.rnd() - 0.5) * 40, -430 - G.rnd() * 60, 13, { g: 330, life: 5 }); G.ev('spark', x, y, { type: 'spout' }); }
    if (e.tt > 2.6) st(e, 'move');
  } else if (Z.next <= 0) {
    Z.next = 3.5 * rst(G); const w = Z.wave++ % 4;
    if (w === 0 || w === 2) { st(e, 'spout'); e.n = 0; G.ev('tele', e.x - 170, e.y - 230, { type: 'whale' }); }
    if (w === 1) { const m = Math.round(6 * D.cnt); for (let i = 0; i < m; i++) G.moth(i & 1 ? 1670 : -70, 110 + i * 60, i & 1 ? -190 : 190, 0, 1.2); }
    if (w === 3 && G.S.enemies.filter(q => q.type === 'squid').length < 2) G.spawn('squid', 1700, 200, { hx: 1440, hy: 230 + G.rnd() * 160 });
    if (w === 2 && Z.wave > 4) G.snip(1680, 160);
  }
}
// ---------------------------------------------------------------- cat
const REST = { L: { x: 1060, y: 770 }, R: { x: 1440, y: 790 } };
function startCat(G, phase) {
  const paw = k => ({ x: REST[k].x, y: REST[k].y, up: 0.35, st: 'rest', tt: 0, k });
  const b = G.S.boss = { phase, tired: 0, st: 'idle', tt: 0, lookX: 700, lookY: 450, x: FACE.x, y: 400, pawL: paw('L'), pawR: paw('R'), lid: phase === 1 ? 0.25 : 0, mood: ['play', 'angry', 'scared'][phase - 1], hit: 0 };
  Object.assign(G.set, { b, next: 2.6, i: 0, third: 1, purr: 0 }); G.ev('bossPhase', b.x, b.y, { n: phase }); G.ev('roar', b.x, b.y, { n: phase });
  if (phase === 3) { G.S.dark = Math.max(G.S.dark, 0.7); [[250, 210], [560, 690], [760, 240], [230, 700], [1130, 740], [1390, 190]].forEach(([x, y], i) => G.lamp(x, y, i % 4, { need: 3.3, still: true, dim: 1 / (24 * rst(G)) })); }
}
const P1 = ['swat', 'swat', 'yarn', 'swat', 'swat', 'swat', 'yarn', 'swat'], P2 = ['double', 'fur', 'gust', 'double', 'hair', 'fur', 'double', 'hair'], P3 = ['swat', 'swat', 'hair', 'double', 'swat'];
function swat(G, paw, delay, p) {
  if (paw.st !== 'rest' || !p) return; paw.tx = clamp(p.x + p.vx * 0.25, 130, 1500); paw.ty = clamp(p.y + p.vy * 0.25, 120, 790);
  paw.st = 'aim'; paw.tt = -delay; paw.T = Math.max(0.9, 1.15 * G.D.tele * (G.set.b.phase === 1 ? 1.08 : 1)); G.ev('tele', paw.tx, paw.ty, { type: 'paw' });
}
function pawStep(G, w, dt) {
  w.tt += dt; const k = 1 - Math.exp(-dt * 7), R = 118;
  if (w.st === 'aim') {
    if (w.tt > 0) { w.x += (w.tx + 70 - w.x) * k; w.y += (w.ty - 130 - w.y) * k; w.up = lerp(w.up, 1, k); G.tele({ k: 'paw', x: w.tx, y: w.ty, r: R, a: 0, w: 0, p: Math.min(1, w.tt / w.T) }); }
    if (w.tt >= w.T) { w.st = 'slam'; w.tt = 0; w.sx = w.x; w.sy = w.y; }
  } else if (w.st === 'slam') {
    const q = Math.min(1, w.tt / 0.1); w.x = lerp(w.sx, w.tx, q); w.y = lerp(w.sy, w.ty, q); w.up = 1 - q;
    if (q >= 1) { w.st = 'down'; w.tt = 0; G.ev('paw', w.tx, w.ty, { n: 1 }); for (const p of G.alive()) if (Math.hypot(p.x - w.tx, p.y - w.ty) < R + 6) G.hurt(p); }
  } else if (w.st === 'down') { w.up = 0; if (w.tt > (G.set.b.phase === 1 ? 1.7 : 1.35) * rst(G)) { w.st = 'back'; w.tt = 0; } }
  else { const r = REST[w.k]; w.x += (r.x - w.x) * k * 0.6; w.y += (r.y - w.y) * k * 0.6; w.up = lerp(w.up, 0.35, k * 0.6); if (w.st === 'back' && w.tt > 0.7) w.st = 'rest'; }
}
export function tickle(G, amt) { // amt 0..1
  const b = G.set.b, S = G.S; if (!b || b.tired >= 1) return;
  const late = 1 + Math.max(0, G.set.t - 80) / 25, rate = b.mood === 'sleepy' ? 1 / 4 : b.phase === 1 ? 1 / 72 : b.phase === 2 ? 1 / 74 : 0;
  b.tired = Math.min(1, b.tired + rate * amt * late / (b.mood === 'sleepy' ? 1 : G.hscale() * G.D.hp)); b.hit = Math.min(1, b.hit + amt * 4);
  if (G.set.purr <= 0 && amt > 0) { G.set.purr = 0.7; G.ev('purr', b.x, b.y + 40); }
  if (b.mood !== 'sleepy' && b.tired > G.set.third * 0.25) { G.set.third++; for (let i = 0; i < 4; i++) G.shard(b.x - 120 + i * 40, b.y + 60, -140 - 40 * i, -90); }
}
function cat(G, dt) {
  const Z = G.set, b = Z.b, S = G.S, D = G.D; b.tt += dt; b.hit = Math.max(0, b.hit - dt * 3); Z.purr -= dt;
  let best = null, bm = 30; for (const t of G.threads) if (t.live && t.mov * t.str > bm) { bm = t.mov * t.str; best = t; }
  if (best && b.mood !== 'sleep') { const k = 1 - Math.exp(-dt * 5); b.lookX += ((best.x1 + best.x2) / 2 - b.lookX) * k; b.lookY += ((best.y1 + best.y2) / 2 - b.lookY) * k; }
  b.x = 1190 + Math.sin(Z.t * 0.6) * 14 + (b.lookX - 800) * 0.012; b.y = 400 + Math.sin(Z.t * 0.9) * 8;
  pawStep(G, b.pawL, dt); pawStep(G, b.pawR, dt);
  // threads tickling
  let a = 0; for (const t of G.threads) if (t.live) {
    const sweep = 0.4 + 0.6 * Math.min(1, t.mov / 260), v = t.dps * sweep;
    if (segDist(b.x, b.y + 20, t.x1, t.y1, t.x2, t.y2) < FACE.r - 20) a = Math.max(a, v) + Math.min(a, v) * 0.35;
    for (const w of [b.pawL, b.pawR]) if (w.st === 'down' && segDist(w.x, w.y, t.x1, t.y1, t.x2, t.y2) < 85) { const q = v * 1.35; a = Math.max(a, q) + Math.min(a, q) * 0.35; if (G.rnd() < 0.08) G.ev('hit', w.x, w.y, { type: 'paw' }); }
  }
  if (a > 0 && b.tired < 1) tickle(G, a * dt);
  if (b.mood === 'sleep') { b.lid = lerp(b.lid, 1, dt * 2); return; }
  if (b.mood === 'sleepy') { b.lid = lerp(b.lid, 0.3 + 0.6 * b.tired, dt * 2); if (b.tired >= 1) { b.mood = 'sleep'; b.st = 'sleep'; b.tt = 0; Z.done = true; G.ev('purr', b.x, b.y, { n: 2 }); } return; }
  b.lid = lerp(b.lid, b.phase === 1 ? 0.12 + 0.35 * b.tired : b.phase === 2 ? 0.3 * b.tired : 0, dt * 2);
  if (b.phase === 3) {
    const L = S.lamps; if (L.length && L.every(l => l.lit)) { b.mood = 'sleepy'; b.st = 'sleepy'; b.tt = 0; b.tired = 0; for (const l of L) { l.dim = 0; l.p = 1; } S.bullets.length = 0; G.fleeAll(); G.env.dark = 0.25; for (const w of [b.pawL, b.pawR]) if (w.st !== 'rest') { w.st = 'back'; w.tt = 0; } G.ev('purr', b.x, b.y, { n: 3 }); return; }
  } else if (b.tired >= 1) { Z.done = true; G.fleeAll(); return; }
  if (b.st === 'fur') {
    if (b.tt < Z.T) { G.tele({ k: 'circle', x: 1060, y: 420, r: 110, a: 0, w: 0, p: b.tt / Z.T }); }
    else if (Z.v < (D.bul > 1.2 ? 3 : 2) && b.tt > Z.T + Z.v * 0.75) { const p = G.pick(0.6) || { x: 400, y: 450 }, n = Math.round(13 * (0.6 + 0.4 * D.bul)), c = Math.round((n - 1) / 2) + [-2, 2, 0][Z.v % 3], a0 = Math.atan2(p.y - 420, p.x - 1060); fan(G, 1060, 420, a0, n, 1.75, 330 * D.spd, { k: 'fur', r: 11, gap: i => i === c || i === c + 1 || i === c - 4 || i === c + 5 }); Z.v++; G.ev('spark', 1060, 420, { type: 'fur' }); }
    if (b.tt > Z.T + 2) { b.st = 'idle'; b.tt = 0; }
  } else if (b.st !== 'idle' && b.tt > 1.6) { b.st = 'idle'; b.tt = 0; }
  Z.next -= dt; if (Z.next > 0) return;
  const pat = [P1, P2, P3][b.phase - 1], m = pat[Z.i++ % pat.length], set = s => { b.st = s; b.tt = 0; }; Z.next = [2.1, 2.3, 1.7][b.phase - 1] * rst(G);
  const p = G.pick(0.6), L = p && p.y > 480 ? b.pawL : b.pawR, O = L === b.pawL ? b.pawR : b.pawL, free = L.st === 'rest' ? L : O;
  if (m === 'swat') { set('swat'); swat(G, free, 0, p); }
  if (m === 'double') { set('swat'); swat(G, free, 0, p); const q = G.pick(0.4); swat(G, free === L ? O : L, 0.4, q && q !== p ? q : p && { x: p.x + (p.x > 700 ? -220 : 220), y: p.y, vx: 0, vy: 0 }); Z.next += 0.7; }
  if (m === 'yarn') { set('yarn'); G.ev('tele', 1300, 700, { type: 'yarn' }); const n = D.bul > 1.2 ? 3 : 2; for (let i = 0; i < n; i++) G.bullet('yarn', 1640, 200 + i * 220, -260 * D.spd - i * 40, -80, 34, { g: 420, life: 8, hp: 0.55, bounce: true }); }
  if (m === 'fur') { set('fur'); Z.T = 0.95 * D.tele; Z.v = 0; Z.next += 1.3; G.ev('tele', 1060, 420, { type: 'fur' }); }
  if (m === 'gust') { set('purr'); G.gust(-250 * D.spd, 0, 2.2); G.ev('purr', b.x, b.y, { n: 1 }); }
  if (m === 'hair') { set('hair'); const n = b.phase === 3 ? 1 : 2; for (let i = 0; i < n; i++) G.bullet('ink', 1080, 430, -330 + i * 120, -190 + i * 280, 28, { v: 2, life: 1.7, burst: Math.round(3 * D.cnt) }); G.ev('spark', 1080, 430, { type: 'hair' }); }
}
