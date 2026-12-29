// 《牽光》 simulation. Fixed 1/60 step, deterministic from seed. API: see DESIGN.md.
// Extra (added) fields: state.over null|'clear'|'down'|'victory' · state.trails [{x1,y1,x2,y2,p}] (燭淚 fire)
//  · bullet.v 0 | 1 = tailor's scissors (cuts threads, not blockable) | 2 = hairball (bursts into moths)
//  · boss.lookX/lookY are absolute play-area coordinates · tele 'line': from x,y along a, width w, length r; 'gust': a = direction.
// Threads to a DOWN lantern are listed too (they relight, they do not burn).
// Flow: segments advance by themselves ('segment' n = new index, 2.4 s breather, state.clearedAt>0 meanwhile);
//  after 'stageClear' | 'teamDown' | 'victory' the sim idles (state.over) until start().
import { W, H, MARGIN, DIFF, clamp, lerp, up, reachOf, strAt, segDist, stepLocal, CROSS_WIN } from './shared.js';
import { pack, unpack, lerpState, RADIUS } from './net.js';
import { botInput } from './bots.js';
import { updateEnemy, HP } from './enemies.js';
import { startSet, updateSet, tickle, FACE } from './setpieces.js';
import { SEGS, build } from './waves.js';
export { pack, unpack, lerpState, stepLocal };
export { danger, focusOf } from './bots.js';
export { cdTime, reachOf, strAt } from './shared.js';
const PAIRS = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]], DPS = 92, NAP = 8, DASH_DMG = 46, SHARDS_PER_HEAL = 12, ALL_DOWN = 9;
const HSCALE = [1, 1, 1.35, 1.65, 1.9], HOME = [[430, 450], [300, 300], [300, 600], [190, 450]], MAXE = 26, MAXB = 60, MAXT = 148;
export function createSim({ seed = 1, difficulty = 'normal' } = {}) {
  let rs = (seed >>> 0) || 1, nid = 1;
  const rnd = () => { rs = (rs + 0x6D2B79F5) | 0; let t = Math.imul(rs ^ (rs >>> 15), 1 | rs); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const D = DIFF[difficulty] || DIFF.normal, IDS = ['koi', 'crane', 'fox', 'dragon'], events = [];
  const S = {
    stage: 0, seg: 0, t: 0, scroll: 0, scrollV: 90, dark: 0, rain: 0, wind: { x: 0, y: 0 }, clearedAt: 0, over: null,
    players: IDS.map((c, i) => ({ slot: i, char: c, bot: true, name: '', x: HOME[i][0], y: HOME[i][1], vx: 0, vy: 0, face: 1, hp: 4, maxHp: 4, down: false, revive: 0, inv: 0, dash: 0, cd: 0, hurt: 0, ups: [] })),
    threads: [], enemies: [], bullets: [], lamps: [], shards: [], tele: [], trails: [], boss: null, bank: 0,
    score: { shards: 0, lamps: 0, lampsTotal: 0, downs: 0, cross: 0, time: 0 },
    stats: IDS.map(() => ({ dmg: 0, lamps: 0, dash: 0, cross: 0, revives: 0, downs: 0 })),
  };
  const P = S.players, inp = P.map(() => ({ mx: 0, my: 0, req: false, held: false, x: undefined, y: undefined, idle: 0 })), cut = new Float64Array(6);
  const asleep = p => p.bot || inp[p.slot].idle > NAP, nap = p => !p.bot && inp[p.slot].idle > NAP; // a lantern nobody steers barely burns
  let awake = true;
  const maxHp = p => 4 + (p.char === 'dragon' ? 1 : 0) + D.extraHp + up(p, 'wax'); P.forEach(p => { p.hp = p.maxHp = maxHp(p); });
  const G = {
    S, D, rnd, threads: [], env: { dark: 0, rain: 0, scrollV: 90 }, segT: 0, segLit: 0, set: null, w: null, wi: 0, sT: 0, gu: null, allDown: 0, trails: [],
    ev(t, x, y, o) { if (events.length < 400) events.push({ t, x: Math.round(x), y: Math.round(y), ...o }); },
    talk(key) { G.ev('talk', 800, 450, { key }); },
    nap, alive: () => P.filter(p => !p.down), humans: () => P.filter(p => !p.bot).length, hscale: () => HSCALE[G.humans()],
    near(x, y, humanBias = 1) { let b = null, bd = 1e9; for (const p of P) if (!p.down) { const d = Math.hypot(p.x - x, p.y - y) * (p.bot ? 1 : nap(p) ? 0.35 : humanBias); if (d < bd) { bd = d; b = p; } } return b; },
    pick(human) { const L = G.alive(), h = L.filter(p => !p.bot); const Q = h.length && rnd() < human ? h : L; return Q.length ? Q[(rnd() * Q.length) | 0] : null; },
    center() { const L = G.alive(), n = L.length || 1; let x = 0, y = 0; for (const p of L) { x += p.x; y += p.y; } return L.length ? { x: x / n, y: y / n } : { x: 600, y: 450 }; },
    tele(o) { if (S.tele.length < 12) S.tele.push(o); },
    spawn(type, x, y, o = {}) {
      if (S.enemies.length >= MAXE - 1 && type !== 'mothqueen' && type !== 'crab' && type !== 'whale') return null;
      const hp = (o.hp || HP[type]) * D.hp, e = { id: nid++, type, x, y, vx: 0, vy: 0, face: -1, hp01: 1, hit: 0, st: 'move', tt: 0, r: RADIUS[type], a: 0, max: hp, h: hp, life: 0, hitCd: 0, ph: rnd() * 6.28, n: 0, arm: type === 'stone' ? 0.12 : 1, ...o };
      delete e.hp; S.enemies.push(e); return e;
    },
    moth(x, y, vx, vy, hold) { return G.spawn('moth', x, y, { vx: vx * D.spd, vy: vy * D.spd, hold, sp: (142 + rnd() * 30) * D.spd * [0.88, 1, 1.08, 1][S.stage] }); },
    snip(x, y) { return G.spawn('snip', x, y, { hx: x > 800 ? 1500 : 100, hy: y }); },
    bullet(k, x, y, vx, vy, r, o = {}) { if (S.bullets.length >= MAXB) return; const b = { id: nid++, k, x, y, vx, vy, r, v: 0, life: 9, ...o }; b.k = k; b.r = r; delete b.gap; S.bullets.push(b); },
    lamp(x, y, k, o = {}) { const l = { id: nid++, x, y, k, p: 0, lit: false, need: 0.42, ...o }; S.lamps.push(l); S.score.lampsTotal++; return l; },
    shard(x, y, vx = 0, vy = -60) { if (S.shards.length < 24) S.shards.push({ id: nid++, x, y, vx, vy, life: 9 }); },
    gust(x, y, d) { G.gu = { x, y, d, t: -1.1 }; G.ev('tele', x < 0 ? 1500 : x > 0 ? 100 : 800, 450, { type: 'gust' }); },
    fleeAll() { for (const e of S.enemies) if (e.type !== 'whale' && e.st !== 'die') e.flee = true; S.bullets.length = 0; },
    cutThread(t, x, y) { t.live = false; if (up(P[t.a], 'knot') || up(P[t.b], 'knot')) { t.live = true; if (rnd() < 0.3) G.ev('spark', x, y, { type: 'knot' }); return; } cut[t.i] = 2.5; G.ev('cut', x, y, { slot: t.a }); },
    hurt(p) {
      if (p.down || p.inv > 0 || p.dash > 0 || S.over || S.clearedAt > 0) return false;
      p.hp--; p.hurt = 1; p.inv = D.inv; G.ev('hurt', p.x, p.y, { slot: p.slot, n: p.hp });
      if (p.hp <= 0) { p.hp = 0; p.down = true; p.revive = 0; p.dash = 0; p._d = null; S.score.downs++; S.stats[p.slot].downs++; G.ev('down', p.x, p.y, { slot: p.slot }); }
      return true;
    },
    damage(e, amt, a, b, x, y) {
      if (e.st === 'die' || e.type === 'whale' || e.flee) return; amt = Math.min(e.h, amt / G.hscale()); if (S.t && G.segT > 95) amt *= 1 + (G.segT - 95) / 20;
      e.h -= amt; e.hp01 = Math.max(0, e.h / e.max); e.hit = 1; if (a >= 0) S.stats[a].dmg += b >= 0 ? amt / 2 : amt; if (b >= 0) S.stats[b].dmg += amt / 2;
      if (e.hitCd <= 0) { e.hitCd = 0.16; G.ev('hit', x, y, { type: e.type }); }
      if (e.h <= 0.01) {
        e.st = 'die'; e.tt = 0; e.vx = e.vy = 0; const big = e.type === 'mothqueen' || e.type === 'crab'; G.ev('kill', e.x, e.y, { type: e.type, slot: a });
        const n = big ? 8 : e.type === 'moth' ? (rnd() < 0.34 ? 1 : 0) : 2; for (let i = 0; i < n; i++) G.shard(e.x + (rnd() - 0.5) * 50, e.y, (rnd() - 0.5) * 160, -60 - rnd() * 80);
        if (big) { for (const o of S.enemies) if (o !== e) o.flee = true; S.bullets.length = 0; }
      }
    },
  };
  function reviveP(p, hp) { p.down = false; p.hp = Math.min(p.maxHp, hp); p.revive = 0; p.inv = 2; p.vx = p.vy = 0; }
  function begin(stage, seg) {
    S.stage = stage; S.seg = seg; S.clearedAt = 0; S.over = null; G.segT = 0; G.sT = 0; G.segLit = 0; G.wi = 0; G.allDown = 0; G.gu = null; G.set = null; G.t2 = null;
    if (S.boss && stage !== 3) S.boss = null; const d = SEGS[stage][seg]; G.env = { dark: d.dark, rain: d.rain, scrollV: d.scrollV }; G.w = build(G, stage, seg);
    if (d.set) { S.lamps = S.lamps.filter(l => l.x < 1500 && !d.set.startsWith('cat') && !d.set.startsWith('wh')); startSet(G, d.set); G.t2 = [[1.4, d.talk], [6.5, d.talk2]]; }
  }
  function threads(dt) {
    G.threads.length = 0; S.threads.length = 0; awake = P.some(p => !asleep(p)) || !G.humans();
    for (let i = 0; i < 6; i++) {
      cut[i] = Math.max(0, cut[i] - dt); const p = P[PAIRS[i][0]], q = P[PAIRS[i][1]], d = Math.hypot(p.x - q.x, p.y - q.y), R = reachOf(p, q), str = strAt(d, R);
      if (p.down && q.down) continue; if (str <= 0 && cut[i] <= 0) continue;
      const dead = p.down || q.down; S.threads.push({ a: p.slot, b: q.slot, str: Math.max(0.15, str) * (dead ? 0.6 : 1), cut: cut[i] }); if (cut[i] > 0 || str <= 0) continue;
      const weak = asleep(p) && asleep(q); let pow = weak ? (awake ? 0.3 : 0.1) : 1;
      for (const o of [p, q]) { if (o.char === 'fox') pow *= d < 260 ? 1.45 : 1.2; pow *= Math.pow(1.35, up(o, 'thick')); }
      const ux = d ? (q.x - p.x) / d : 1, uy = d ? (q.y - p.y) / d : 0, mov = (Math.abs(p.vx * -uy + p.vy * ux) + Math.abs(q.vx * -uy + q.vy * ux)) / 2;
      G.threads.push({ i, a: p.slot, b: q.slot, x1: p.x, y1: p.y, x2: q.x, y2: q.y, str, dead, live: !dead, weak, dps: (0.25 + 0.75 * str) * pow, mov });
    }
  }
  function dashHits(p, x0, y0) {
    const k = p.bot ? 0.5 : 1, seen = p._seen;
    for (const e of S.enemies) if (!seen.has(e.id) && e.st !== 'die' && segDist(e.x, e.y, x0, y0, p.x, p.y) < e.r + 38) { seen.add(e.id); G.damage(e, DASH_DMG * k * (e.type === 'stone' ? 1 : Math.max(0.45, e.arm)), p.slot, -1, e.x, e.y); }
    for (const l of S.lamps) if (!l.lit && !seen.has(l.id) && segDist(l.x, l.y, x0, y0, p.x, p.y) < 70) { seen.add(l.id); feedLamp(l, 0.22 * k / Math.max(0.42, l.need) * 1.6, p.slot, -1); }
    for (const b of S.bullets) if (b.bounce && segDist(b.x, b.y, x0, y0, p.x, p.y) < b.r + 30) { b.life = 0; G.ev('kill', b.x, b.y, { type: 'yarn' }); G.shard(b.x, b.y); if (G.set && G.set.b) tickle(G, 0.4); }
    if (S.boss && !seen.has(-1) && segDist(S.boss.x, S.boss.y + 20, x0, y0, p.x, p.y) < FACE.r - 40) { seen.add(-1); tickle(G, 0.45 * k); }
  }
  function onDash(p, d) {
    p.inv = Math.max(p.inv, d.T + 0.12); p._seen = new Set(); p._to = d.to; p._at = S.t; S.stats[p.slot].dash++; G.ev('dash', p.x, p.y, { slot: p.slot, n: d.to });
    const q = d.to >= 0 ? P[d.to] : null; if (!q || q.down) return;
    if (q._to === p.slot && S.t - q._at < CROSS_WIN) {
      q._to = p._to = -1; const x = (p.x + q.x) / 2, y = (p.y + q.y) / 2, i = PAIRS.findIndex(r => r[0] === Math.min(p.slot, q.slot) && r[1] === Math.max(p.slot, q.slot)); cut[i] = 0;
      G.ev('cross', x, y, { slot: p.slot, n: q.slot }); S.score.cross++; S.stats[p.slot].cross++; S.stats[q.slot].cross++; p.inv = Math.max(p.inv, 0.7); q.inv = Math.max(q.inv, 0.7);
      for (const e of S.enemies) if (Math.hypot(e.x - x, e.y - y) < 290 + e.r) G.damage(e, 80 * (e.type === 'stone' ? 1 : Math.max(0.6, e.arm)), p.slot, q.slot, e.x, e.y);
      for (const l of S.lamps) if (!l.lit && Math.hypot(l.x - x, l.y - y) < 290) feedLamp(l, 0.5, p.slot, q.slot);
      clearBullets(x, y, 340); if (S.boss && Math.hypot(S.boss.x - x, S.boss.y - y) < 420) tickle(G, 1.1);
    } else if (q.bot && q._b && rnd() < 0.5) { q._b.resp = 0.1 + rnd() * 0.22; q._b.rs = p.slot; }
  }
  const clearBullets = (x, y, r) => { for (const b of S.bullets) if (b.life > 0 && Math.hypot(b.x - x, b.y - y) < r) { b.life = 0; b.burst = 0; G.ev('block', b.x, b.y, { type: b.k }); } };
  function feedLamp(l, amt, a, b) {
    l.p = Math.min(1, l.p + amt); if (l.p < 1 || l.lit) return; l.lit = true; const first = !l.once; l.once = true; G.segLit++; G.ev('lamp', l.x, l.y, { slot: a, n: S.score.lamps + 1 });
    if (first) { S.score.lamps++; if (a >= 0) S.stats[a].lamps++; if (b >= 0) S.stats[b].lamps++; for (let i = 0; i < 2; i++) G.shard(l.x, l.y - 20, (rnd() - 0.5) * 140, -90); }
  }
  function stepPlayers(dt) {
    for (const p of P) {
      p.inv = Math.max(0, p.inv - dt); p.hurt = Math.max(0, p.hurt - dt * 2.2); const x0 = p.x, y0 = p.y, was = !!p._d; let i, d, I = inp[p.slot];
      if (p.bot) i = p.down ? { mx: 0, my: 0 } : botInput(G, p, dt);
      else { i = { mx: I.mx, my: I.my, dash: I.req }; I.idle = Math.hypot(I.mx, I.my) > 0.05 || I.req || I.moved ? 0 : I.idle + dt; I.req = I.moved = false; }
      if (!p.bot && I.x !== undefined && !p.down && !was) { // remote human owns its position
        const vx = p.vx, vy = p.vy; d = stepLocal(p, i, dt, S);
        if (!d) { const dx = I.x - x0, dy = I.y - y0, L = Math.hypot(dx, dy), m = L > 420 ? L : 1150 * dt; p.x = clamp(L > m ? x0 + dx / L * m : I.x, MARGIN, W - MARGIN); p.y = clamp(L > m ? y0 + dy / L * m : I.y, MARGIN, H - MARGIN); p.vx = lerp(vx, (p.x - x0) / dt, 0.25); p.vy = lerp(vy, (p.y - y0) / dt, 0.25); }
      } else d = stepLocal(p, i, dt, S);
      if (d) onDash(p, d);
      if (d || was) {
        dashHits(p, x0, y0);
        if (!p._d) {
          if (p._from && up(p, 'trail')) { G.trails.push({ x1: p._from.x, y1: p._from.y, x2: p.x, y2: p.y, p: 1, slot: p.slot, n: up(p, 'trail') }); if (G.trails.length > 6) G.trails.shift(); }
          if (up(p, 'bell')) { clearBullets(p.x, p.y, 170 + 60 * up(p, 'bell')); G.ev('spark', p.x, p.y, { type: 'bell', slot: p.slot }); for (const e of S.enemies) if (e.type === 'moth' && Math.hypot(e.x - p.x, e.y - p.y) < 220) { const L = Math.hypot(e.x - p.x, e.y - p.y) || 1; e.vx = (e.x - p.x) / L * 420; e.vy = (e.y - p.y) / L * 420; e.hold = 0.5; } }
        }
      }
      if (d) p._from = { x: x0, y: y0 };
    }
  }
  function stepRevive(dt) {
    let anyHumanUp = G.humans() === 0;
    for (const p of P) {
      if (!p.down) { if (!p.bot) anyHumanUp = true; continue; }
      let r = 0, by = -1; for (const t of G.threads) if (t.dead && (t.a === p.slot || t.b === p.slot)) {
        const q = P[t.a === p.slot ? t.b : t.a], v = (0.35 + 0.65 * t.str) * (q.char === 'dragon' ? 1.45 : 1) * Math.pow(1.6, up(q, 'ember')) * (q.bot ? 0.6 : 1) * (q.bot && nap(p) ? 0.05 : 1);
        if (v > r) { r = v; by = q.slot; }
      }
      p.revive = clamp(p.revive + (r > 0 ? r / D.revive : -0.12) * dt, 0, 1);
      if (p.revive >= 1) { reviveP(p, 2 + up(P[by], 'ember')); S.stats[by].revives++; G.ev('relight', p.x, p.y, { slot: p.slot, n: by }); }
    }
    if (!awake && S.stage + S.seg > 0 && (G.gut = (G.gut || 0) + dt) > 6) { G.gut = 0; for (const p of P) if (nap(p)) { p.inv = 0; G.hurt(p); } } // nobody at the wheel: flames gutter
    G.allDown = anyHumanUp ? 0 : G.allDown + dt;
    if (P.every(p => p.down) || G.allDown > ALL_DOWN) { for (const p of P) p.down = true; S.over = 'down'; G.ev('teamDown', 800, 450); }
  }
  function stepBullets(dt) {
    for (const b of S.bullets) {
      if (b.life <= 0) continue; b.life -= dt; if (b.g) b.vy += b.g * dt; if (b.ax) { b.vx += b.ax * dt; b.vy += b.ay * dt; } const ox = b.x, oy = b.y; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.bounce) { if (b.y > H - b.r) { b.y = H - b.r; b.vy = -Math.abs(b.vy) * 0.96; } if (b.y < b.r) { b.y = b.r; b.vy = Math.abs(b.vy); } if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); } if (b.x > 1750) b.life = 0; }
      else if (b.x < -80 || b.x > W + 120 || b.y > H + 50 || b.y < -260) { b.life = 0; b.burst = 0; }
      if (b.v !== 2) for (const t of G.threads) if (t.live && segDist(b.x, b.y, t.x1, t.y1, t.x2, t.y2) < b.r + 5) {
        if (b.v === 1) { G.cutThread(t, b.x, b.y); continue; }
        if (b.bounce) { b.hp -= dt * t.dps; if (G.set && G.set.b) tickle(G, t.dps * dt * 0.5); if (b.hp <= 0) { b.life = 0; G.shard(b.x, b.y); G.ev('kill', b.x, b.y, { type: 'yarn', slot: t.a }); } break; }
        if (t.str > (t.weak ? 0.6 : b.k === 'fur' ? 0.4 : 0.15)) { b.life = 0; G.ev('block', b.x, b.y, { type: b.k }); break; }
      }
      if (b.life > 0) for (const p of P) if (!p.down && segDist(p.x, p.y, ox, oy, b.x, b.y) < b.r * 0.8 + 20 && G.hurt(p) && !b.v && !b.bounce) { b.life = 0; break; }
      if (b.life <= 0 && b.burst) { G.ev('spark', b.x, b.y, { type: 'burst' }); for (let i = 0; i < b.burst; i++) { const a = i / b.burst * 6.28; G.moth(b.x, b.y, Math.cos(a) * 190, Math.sin(a) * 190, 0.7); } }
    }
    S.bullets = S.bullets.filter(b => b.life > 0);
  }
  function burn(dt) {
    for (const e of S.enemies) {
      if (e.st === 'die' || e.type === 'whale' || e.flee || e.x > 1640 || e.x < -40) continue; let best = null, sum = 0;
      for (const t of G.threads) if (t.live && segDist(e.x, e.y, t.x1, t.y1, t.x2, t.y2) < e.r * 0.9 + 9) { sum += t.dps; if (!best || t.dps > best.dps) best = t; }
      if (best) { const dx = best.x2 - best.x1, dy = best.y2 - best.y1, k = clamp(((e.x - best.x1) * dx + (e.y - best.y1) * dy) / (dx * dx + dy * dy || 1), 0, 1); G.damage(e, DPS * (best.dps + 0.35 * (sum - best.dps)) * e.arm * dt, best.a, best.b, best.x1 + dx * k, best.y1 + dy * k); }
      for (const f of G.trails) if (segDist(e.x, e.y, f.x1, f.y1, f.x2, f.y2) < e.r + 16) G.damage(e, 42 * f.n * Math.max(0.3, e.arm) * dt, f.slot, -1, e.x, e.y);
    }
    for (const f of G.trails) { f.p -= dt / 2.4; if (rnd() < 0.12) { const k = rnd(); G.ev('spark', lerp(f.x1, f.x2, k), lerp(f.y1, f.y2, k), { type: 'trail' }); } } G.trails = G.trails.filter(f => f.p > 0); S.trails = G.trails;
  }
  function stepLamps(dt) {
    const big = G.set && (G.set.kind === 'whale' || G.set.b), late = G.segT > 90 ? 1 + (G.segT - 90) / 12 : 1;
    for (const l of S.lamps) {
      if (!l.whale && !l.still) l.x -= S.scrollV * dt; if (l.x < 0 || l.x > 1600) continue; let best = null, sum = 0;
      for (const t of G.threads) if (t.live && segDist(l.x, l.y, t.x1, t.y1, t.x2, t.y2) < 52) { sum += t.dps; if (!best || t.dps > best.dps) best = t; }
      if (l.dim && l.lit && !best) { l.p -= l.dim * dt; if (l.p < 0.3) { l.lit = false; l.p = 0.3; G.ev('spark', l.x, l.y, { type: 'dim' }); } }
      if (best) { const a = Math.min(1.6, best.dps + 0.35 * (sum - best.dps)) * dt / l.need * late / (big ? Math.sqrt(G.hscale() * D.hp) : 1); if (l.lit) l.p = Math.min(1, l.p + a); else feedLamp(l, a, best.a, best.b); }
    }
    S.lamps = S.lamps.filter(l => l.x > -120);
  }
  function stepShards(dt) {
    for (const s of S.shards) {
      s.life -= dt; s.vx += (-S.scrollV * 0.5 - s.vx) * dt * 1.5; s.vy += (18 - s.vy) * dt * 1.6; let got = -1;
      for (const p of P) if (!p.down) { const d = Math.hypot(p.x - s.x, p.y - s.y), m = up(p, 'magnet'); if (d < 62) got = p.slot; else if (m && d < 340 + 120 * m) { s.vx += (p.x - s.x) / d * 2600 * dt; s.vy += (p.y - s.y) / d * 2600 * dt; } }
      const sp = Math.hypot(s.vx, s.vy); if (sp > 620) { s.vx *= 620 / sp; s.vy *= 620 / sp; }
      s.x += s.vx * dt; s.y = Math.min(H - 40, s.y + s.vy * dt); if (got < 0) for (const t of G.threads) if (t.live && segDist(s.x, s.y, t.x1, t.y1, t.x2, t.y2) < 26) { got = t.a; break; }
      if (got >= 0) { s.life = 0; S.score.shards++; S.bank = Math.min(1, S.bank + 1 / SHARDS_PER_HEAL); G.ev('shard', s.x, s.y, { slot: got }); } else if (s.x < -30) s.life = 0;
    }
    S.shards = S.shards.filter(s => s.life > 0);
    if (S.bank >= 0.999) { let b = null; for (const p of P) if (!p.down && !nap(p) && p.hp < p.maxHp && (!b || p.hp - (p.bot ? 0 : 0.5) < b.hp - (b.bot ? 0 : 0.5))) b = p; if (b) { b.hp++; S.bank = 0; G.ev('heal', b.x, b.y, { slot: b.slot, n: b.hp }); } }
  }
  function stepScript(dt) {
    if (S.clearedAt > 0) return; G.segT += dt;
    if (G.t2) for (const q of G.t2) if (q[1] && G.segT >= q[0]) { G.talk(q[1]); q[1] = null; }
    if (G.set) return; const w = G.w, it = w.items[G.wi];
    if (it && it.gate && G.sT >= it.t) { if (!it.gate() && G.segT < it.t + 45) { it.n = (it.n || 0) - dt; if (it.n <= 0) { it.n = 3.6; it.idle(); } return; } G.wi++; }
    G.sT += dt; while (G.wi < w.items.length && w.items[G.wi].t <= G.sT && !w.items[G.wi].gate) w.items[G.wi++].f();
    if (G.sT > w.end + 6) for (const e of S.enemies) e.flee = true;
  }
  function checkEnd() {
    if (S.over) return;
    if (S.clearedAt > 0) {
      if (S.t - S.clearedAt < 2.4) return;
      if (S.seg + 1 >= SEGS[S.stage].length) { S.over = S.stage === 3 ? 'victory' : 'clear'; G.ev(S.stage === 3 ? 'victory' : 'stageClear', 800, 450, { n: S.stage }); return; }
      for (const p of P) { if (p.down) { reviveP(p, 2); G.ev('relight', p.x, p.y, { slot: p.slot, n: -1 }); } else if (p.hp < p.maxHp) { p.hp++; G.ev('heal', p.x, p.y, { slot: p.slot, n: p.hp }); } }
      begin(S.stage, S.seg + 1); G.ev('segment', 800, 450, { n: S.seg }); return;
    }
    const set = G.set, foes = S.enemies.filter(e => e.type !== 'whale');
    const ok = set ? set.done || (set.e && set.e.type !== 'whale' && set.e.gone) : G.sT >= G.w.end && !foes.length;
    if (ok) { S.clearedAt = S.t; S.bullets = []; G.fleeAll(); } else if (G.segT > MAXT) { for (const p of P) p.down = true; S.over = 'down'; G.ev('teamDown', 800, 450); }
  }
  const sim = {
    state: S, G,
    setSeat(slot, { char, bot, name } = {}) {
      const p = P[slot]; if (!p) return; if (char && char !== p.char) { p.char = char; const m = maxHp(p); p.hp = p.down ? 0 : clamp(p.hp + m - p.maxHp, 1, m); p.maxHp = m; }
      if (bot !== undefined) p.bot = !!bot; if (name !== undefined) p.name = String(name); p._b = null; const I = inp[slot]; I.mx = I.my = I.idle = 0; I.req = I.held = false; I.x = I.y = undefined;
    },
    setInput(slot, i) {
      const I = inp[slot]; if (!I || !i) return; const f = v => (Number.isFinite(+v) ? clamp(+v, -1, 1) : 0); I.mx = f(i.mx); I.my = f(i.my); if (i.dash && !I.held) I.req = true; I.held = !!i.dash;
      if (Number.isFinite(i.x) && Number.isFinite(i.y)) { if (I.x !== undefined && Math.hypot(i.x - I.x, i.y - I.y) > 1) I.moved = true; I.x = clamp(i.x, MARGIN, W - MARGIN); I.y = clamp(i.y, MARGIN, H - MARGIN); } else I.x = I.y = undefined;
    },
    start(stage = 0, seg = 0) {
      stage = clamp(stage | 0, 0, 3); seg = clamp(seg | 0, 0, SEGS[stage].length - 1); S.enemies = []; S.bullets = []; S.lamps = []; S.shards = []; S.tele = []; G.trails = []; S.trails = []; S.boss = null; S.bank = 0; cut.fill(0); S.wind.x = S.wind.y = 0;
      P.forEach((p, i) => { p.maxHp = maxHp(p); p.hp = p.maxHp; p.down = false; p.revive = 0; p.inv = 1.5; p.hurt = p.cd = p.dash = p.vx = p.vy = 0; p.x = HOME[i][0]; p.y = HOME[i][1]; p.face = 1; p._d = null; p._b = null; p._to = -1; p._at = -9; inp[i].x = inp[i].y = undefined; inp[i].req = false; });
      begin(stage, seg); S.scrollV = G.env.scrollV; S.dark = G.env.dark; S.rain = G.env.rain; threads(0);
    },
    step(dt = 1 / 60) {
      S.t += dt; S.tele = []; const k = 1 - Math.exp(-dt * 0.9); S.dark = lerp(S.dark, G.env.dark, k); S.rain = lerp(S.rain, G.env.rain, k); S.scrollV = lerp(S.scrollV, S.over === 'down' ? 0 : G.env.scrollV, k * 1.2); S.scroll += S.scrollV * dt;
      let wx = 0, wy = 0; if (G.gu) { const g = G.gu; g.t += dt; if (g.t < 0) G.tele({ k: 'gust', x: 800, y: 450, a: Math.atan2(g.y, g.x), w: 900, r: 1600, p: 1 + g.t / 1.1 }); else if (g.t < g.d) { const q = Math.min(1, g.t * 4, (g.d - g.t) * 3); wx = g.x * q; wy = g.y * q; } else G.gu = null; } S.wind.x = wx; S.wind.y = wy;
      stepPlayers(dt); threads(dt);
      if (!S.over) { S.score.time += dt; stepScript(dt); if (G.set) updateSet(G, dt); }
      for (const e of S.enemies) if (HP[e.type]) updateEnemy(G, e, dt);
      S.enemies = S.enemies.filter(e => !e.gone); if (G.set && G.set.kind === 'whale' && G.set.done && G.set.e) { const e = G.set.e; e.x -= 260 * dt * Math.min(1, (S.t - S.clearedAt)); for (const l of G.set.lamps) l.x = e.x + l.ox; }
      stepBullets(dt); burn(dt); stepLamps(dt); stepShards(dt); if (!S.over) stepRevive(dt); checkEnd();
    },
    drain() { return events.splice(0); },
    addUpgrade(slot, id) { const p = P[slot]; if (!p) return; p.ups.push(id); if (id === 'wax') { p.maxHp++; if (!p.down) p.hp++; } },
    segCount: stage => SEGS[stage].length,
    pack: () => pack(S),
  };
  return sim;
}
