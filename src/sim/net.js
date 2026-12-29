// Snapshots: compact arrays of rounded ints.
import { CHAR_IDS, UPGRADES } from '../shared/content.js';
import { lerp } from './shared.js';
export const TYPES = ['moth', 'snip', 'cloud', 'squid', 'stone', 'mothqueen', 'crab', 'whale'];
export const RADIUS = { moth: 18, snip: 30, cloud: 60, squid: 40, stone: 52, mothqueen: 110, crab: 130, whale: 300 };
const STS = ['move', 'tele', 'dash', 'stun', 'shoot', 'rain', 'hug', 'snip', 'die', 'flee', 'idle', 'swat', 'purr', 'fur', 'hair', 'yarn', 'roar', 'sleepy', 'sleep', 'scared', 'spout', 'happy'];
const BK = ['ink', 'yarn', 'fur'], TK = ['line', 'circle', 'paw', 'gust'], MOOD = ['play', 'angry', 'scared', 'sleepy', 'sleep'], OVER = [null, 'clear', 'down', 'victory'];
const UPS = Object.keys(UPGRADES), R = Math.round, h = v => R(v * 100), d1 = v => R(v * 10);
const ST = ['dmg', 'lamps', 'dash', 'cross', 'revives', 'downs'];
export function pack(S) {
  const b = S.boss;
  return {
    v: [S.stage, S.seg, h(S.t), R(S.scroll), R(S.scrollV), h(S.dark), h(S.rain), R(S.wind.x), R(S.wind.y), d1(S.clearedAt), h(S.bank), OVER.indexOf(S.over)],
    p: S.players.map(p => [p.slot, CHAR_IDS.indexOf(p.char), p.bot ? 1 : 0, p.name, R(p.x), R(p.y), R(p.vx), R(p.vy), p.face, p.hp, p.maxHp, p.down ? 1 : 0, h(p.revive), d1(p.inv), h(p.dash), h(p.cd), h(p.hurt), p.ups.map(u => UPS.indexOf(u)).join('')]),
    h: S.threads.map(t => [t.a * 4 + t.b, h(t.str), d1(t.cut)]),
    e: S.enemies.map(e => { const o = [e.id, TYPES.indexOf(e.type), R(e.x), R(e.y), R(e.vx), R(e.vy), e.face, h(e.hp01), h(e.hit), STS.indexOf(e.st), h(e.tt), h(e.a)]; if (e.lit !== undefined) o.push(h(e.lit)); return o; }),
    b: S.bullets.map(q => { const o = [q.id, BK.indexOf(q.k), R(q.x), R(q.y), R(q.vx), R(q.vy), R(q.r)]; if (q.v) o.push(q.v); return o; }),
    l: S.lamps.map(l => [l.id, R(l.x), R(l.y), l.k, h(l.p), l.lit ? 1 : 0]),
    s: S.shards.map(s => [s.id, R(s.x), R(s.y)]),
    q: S.tele.map(t => [TK.indexOf(t.k), R(t.x), R(t.y), h(t.a || 0), R(t.w || 0), R(t.r || 0), h(t.p)]),
    f: S.trails.map(t => [R(t.x1), R(t.y1), R(t.x2), R(t.y2), h(t.p)]),
    B: b ? [b.phase, R(b.tired * 1000), STS.indexOf(b.st), h(b.tt), R(b.lookX), R(b.lookY), R(b.x), R(b.y), R(b.pawL.x), R(b.pawL.y), h(b.pawL.up), R(b.pawR.x), R(b.pawR.y), h(b.pawR.up), h(b.lid), MOOD.indexOf(b.mood), h(b.hit)] : 0,
    c: [S.score.shards, S.score.lamps, S.score.lampsTotal, S.score.downs, S.score.cross, R(S.score.time)],
    z: S.stats.map(s => ST.map(k => R(s[k]))),
  };
}
export function unpack(k) {
  const v = k.v, B = k.B;
  return {
    stage: v[0], seg: v[1], t: v[2] / 100, scroll: v[3], scrollV: v[4], dark: v[5] / 100, rain: v[6] / 100, wind: { x: v[7], y: v[8] }, clearedAt: v[9] / 10, bank: v[10] / 100, over: OVER[v[11]],
    players: k.p.map(p => ({ slot: p[0], char: CHAR_IDS[p[1]], bot: !!p[2], name: p[3], x: p[4], y: p[5], vx: p[6], vy: p[7], face: p[8], hp: p[9], maxHp: p[10], down: !!p[11], revive: p[12] / 100, inv: p[13] / 10, dash: p[14] / 100, cd: p[15] / 100, hurt: p[16] / 100, ups: [...p[17]].map(c => UPS[+c]) })),
    threads: k.h.map(t => ({ a: t[0] >> 2, b: t[0] & 3, str: t[1] / 100, cut: t[2] / 10 })),
    enemies: k.e.map(e => { const o = { id: e[0], type: TYPES[e[1]], x: e[2], y: e[3], vx: e[4], vy: e[5], face: e[6], hp01: e[7] / 100, hit: e[8] / 100, st: STS[e[9]], tt: e[10] / 100, r: RADIUS[TYPES[e[1]]], a: e[11] / 100 }; if (e.length > 12) o.lit = e[12] / 100; return o; }),
    bullets: k.b.map(b => ({ id: b[0], k: BK[b[1]], x: b[2], y: b[3], vx: b[4], vy: b[5], r: b[6], v: b[7] || 0 })),
    lamps: k.l.map(l => ({ id: l[0], x: l[1], y: l[2], k: l[3], p: l[4] / 100, lit: !!l[5] })),
    shards: k.s.map(s => ({ id: s[0], x: s[1], y: s[2] })),
    tele: k.q.map(t => ({ k: TK[t[0]], x: t[1], y: t[2], a: t[3] / 100, w: t[4], r: t[5], p: t[6] / 100 })),
    trails: k.f.map(t => ({ x1: t[0], y1: t[1], x2: t[2], y2: t[3], p: t[4] / 100 })),
    boss: B ? { phase: B[0], tired: B[1] / 1000, st: STS[B[2]], tt: B[3] / 100, lookX: B[4], lookY: B[5], x: B[6], y: B[7], pawL: { x: B[8], y: B[9], up: B[10] / 100 }, pawR: { x: B[11], y: B[12], up: B[13] / 100 }, lid: B[14] / 100, mood: MOOD[B[15]], hit: B[16] / 100 } : null,
    score: { shards: k.c[0], lamps: k.c[1], lampsTotal: k.c[2], downs: k.c[3], cross: k.c[4], time: k.c[5] },
    stats: k.z.map(z => { const o = {}; ST.forEach((s, i) => { o[s] = z[i]; }); return o; }),
  };
}
const ang = (a, b, k) => a + (((b - a + Math.PI) % 6.283185307 + 6.283185307) % 6.283185307 - Math.PI) * k;
function mix(o, a, b, k) { if (a && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 500) { o.x = lerp(a.x, b.x, k); o.y = lerp(a.y, b.y, k); } return o; }
function list(A, B, k, key, extra) {
  return B.map(b => { const a = A.find(q => q[key] === b[key]), o = { ...b }; mix(o, a, b, k); if (a && extra) extra(o, a, b); return o; });
}
export function lerpState(a, b, k) {
  if (!a || a.stage !== b.stage || k >= 1) return b;
  const n = (x, y) => lerp(x, y, k);
  const o = { ...b, t: n(a.t, b.t), scroll: b.scroll >= a.scroll ? n(a.scroll, b.scroll) : b.scroll, dark: n(a.dark, b.dark), rain: n(a.rain, b.rain), bank: n(a.bank, b.bank) };
  o.players = list(a.players, b.players, k, 'slot', (q, x, y) => { q.vx = n(x.vx, y.vx); q.vy = n(x.vy, y.vy); q.hurt = n(x.hurt, y.hurt); q.revive = n(x.revive, y.revive); if (x.dash >= y.dash) q.dash = n(x.dash, y.dash); if (x.cd >= y.cd) q.cd = n(x.cd, y.cd); });
  o.threads = b.threads.map(t => { const s = a.threads.find(q => q.a === t.a && q.b === t.b); return s ? { ...t, str: n(s.str, t.str) } : t; });
  o.enemies = list(a.enemies, b.enemies, k, 'id', (q, x, y) => { q.a = ang(x.a, y.a, k); q.hp01 = n(x.hp01, y.hp01); if (x.st === y.st && y.tt >= x.tt) q.tt = n(x.tt, y.tt); });
  o.bullets = list(a.bullets, b.bullets, k, 'id'); o.shards = list(a.shards, b.shards, k, 'id');
  o.lamps = list(a.lamps, b.lamps, k, 'id', (q, x, y) => { q.p = n(x.p, y.p); });
  o.tele = b.tele.map(t => { const s = a.tele.find(q => q.k === t.k && Math.abs(q.x - t.x) + Math.abs(q.y - t.y) < 60 && q.p <= t.p); return s ? { ...t, p: n(s.p, t.p), a: ang(s.a, t.a, k) } : t; });
  if (a.boss && b.boss) {
    const p = a.boss, q = b.boss, pw = (x, y) => ({ x: n(x.x, y.x), y: n(x.y, y.y), up: n(x.up, y.up) });
    o.boss = { ...q, tired: n(p.tired, q.tired), lookX: n(p.lookX, q.lookX), lookY: n(p.lookY, q.lookY), x: n(p.x, q.x), y: n(p.y, q.y), lid: n(p.lid, q.lid), pawL: pw(p.pawL, q.pawL), pawR: pw(p.pawR, q.pawR), tt: p.st === q.st && q.tt >= p.tt ? n(p.tt, q.tt) : q.tt };
  }
  return o;
}
