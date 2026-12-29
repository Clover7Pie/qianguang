// node tools/sim-test.mjs [seeds=10] [normal|all] [quick]   — balance + fuzz + net tests
import { createSim, pack, unpack, lerpState, danger, focusOf, stepLocal } from '../src/sim/index.js';
import { UPGRADES, CHAR_IDS } from '../src/shared/content.js';
const seeds = +process.argv[2] || 10, which = process.argv[3] || 'all', DT = 1 / 60, UP = Object.keys(UPGRADES);
const rng = s => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const POL = { idle: null, novice: { r: 0.45, see: 0.55, sp: 0.8, noise: 110, dash: 0.05 }, average: { r: 0.3, see: 0.82, sp: 0.95, noise: 50, dash: 0.16 }, good: { r: 0.17, see: 0.98, sp: 1, noise: 15, dash: 0.35 } };
function human(slot, pol, R) { // decisions made every r s, applied r*0.6 s later
  let next = R() * pol.r, q = [], cur = { mx: 0, my: 0 }, fid = 0;
  return S => {
    const p = S.players[slot]; next -= DT; let dash = false;
    if (next <= 0) {
      next = pol.r * (0.8 + R() * 0.5); let gx = p.x, gy = p.y; const oth = S.players.filter(o => o !== p), dn = oth.filter(o => o.down).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
      const f = focusOf(S, p.x, p.y, 1000, fid), up = oth.filter(o => !o.down && Math.hypot(o.x - p.x, o.y - p.y) < 560); let want = false;
      if (dn) { const a = Math.atan2(p.y - dn.y, p.x - dn.x); gx = dn.x + Math.cos(a) * 140; gy = dn.y + Math.sin(a) * 140; }
      else if (f && up.length) { fid = f.id; const c = up.reduce((a, b) => (Math.hypot(a.x - f.x, a.y - f.y) < Math.hypot(b.x - f.x, b.y - f.y) ? a : b)), d = Math.hypot(f.x - c.x, f.y - c.y) || 1; gx = f.x + (f.x - c.x) / d * (f.r + 100); gy = f.y + (f.y - c.y) / d * (f.r + 100) + (S.boss || f.r > 80 ? Math.sin(S.t * 2.4) * 90 : 0); want = d < 420; }
      else { gx = 480; gy = 450; }
      gx += (R() - 0.5) * 2 * pol.noise; gy += (R() - 0.5) * 2 * pol.noise; gx = Math.min(1500, Math.max(80, gx)); gy = Math.min(820, Math.max(80, gy));
      const dx = gx - p.x, dy = gy - p.y, d = Math.hypot(dx, dy) || 1, s = Math.min(1, d / 90) * pol.sp; let mx = dx / d * s, my = dy / d * s; const a = danger(S, p.x, p.y, pol.sp);
      if (a.m > 0.05 && R() < pol.see) { const w = Math.min(1, a.m); mx = mx * (1 - w) + a.x / a.m * w * pol.sp; my = my * (1 - w) + a.y / a.m * w * pol.sp; if (a.m > 0.9 && R() < pol.dash) dash = true; }
      if (want && p.cd <= 0 && R() < pol.dash) dash = true; q.push({ at: S.t + pol.r * 0.6, mx, my, dash });
    }
    let d2 = false; while (q.length && q[0].at <= S.t) { cur = q.shift(); d2 = cur.dash; } return { mx: cur.mx, my: cur.my, dash: d2 };
  };
}
function mk(seed, diff, nh, stage) { const s = createSim({ seed: seed * 7919 + 13, difficulty: diff }); CHAR_IDS.forEach((c, i) => s.setSeat(i, { char: CHAR_IDS[(i + seed) % 4], bot: i >= nh, name: c })); const R = rng(seed + 5); for (let i = 0; i < 4; i++) for (let k = 0; k < Math.min(3, stage); k++) s.addUpgrade(i, UP[(R() * 9) | 0]); return s; }
const perf = { ms: 0, n: 0, maxE: 0, maxB: 0 };
function play(seed, diff, nh, polName, stage, seg) {
  const sim = mk(seed, diff, nh, stage), S = sim.state, R = rng(seed * 31 + 7), pol = POL[polName], H = pol && Array.from({ length: nh }, (_, i) => human(i, pol, R)); sim.start(stage, seg); let hurts = 0, t = 0; const t0 = performance.now();
  for (;;) { if (H) for (let i = 0; i < nh; i++) sim.setInput(i, H[i](S)); sim.step(DT); t += DT; perf.maxE = Math.max(perf.maxE, S.enemies.length); perf.maxB = Math.max(perf.maxB, S.bullets.length); for (const e of sim.drain()) if (e.t === 'hurt' && e.slot < nh) hurts++; if (S.seg !== seg || S.over || t > 160) break; }
  perf.ms += performance.now() - t0; perf.n += t / DT; return { ok: S.over !== 'down' && t < 160, t, hurts: hurts / nh, downs: S.score.downs };
}
const bad = [], pc = v => String(Math.round(v * 100)).padStart(4) + '%';
function table(diff, nh, pols) {
  console.log(`\n== ${diff}, ${nh} human(s): clear% / seconds(cleared) / hits per human / downs`); const tot = {};
  for (let st = 0; st < 4; st++) for (let sg = 0; sg < (st === 3 ? 3 : 5); sg++) {
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(st + '.' + sg)) continue; // e.g. ONLY=1.4,3.2
    let line = `s${st}.${sg} `; for (const P of pols) {
      const r = []; for (let i = 1; i <= seeds; i++) r.push(play(i, diff, nh, P, st, sg)); const ok = r.filter(x => x.ok), av = (l, k) => (l.length ? l.reduce((a, b) => a + b[k], 0) / l.length : 0), c = ok.length / r.length, sec = av(ok.length ? ok : r, 't');
      const T = tot[P] || (tot[P] = { t: 0, try: 0, c: 0 }); T.t += sec; T.try += (1 / Math.max(0.1, c) - 1) * av(r.filter(x => !x.ok), 't'); T.c += c / 18; line += ` | ${P[0]} ${pc(c)} ${sec.toFixed(0).padStart(3)}s ${av(r, 'hurts').toFixed(1)}h ${av(r, 'downs').toFixed(1)}d`;
      if (diff === 'normal') { const need = P === 'novice' ? (nh > 1 ? 0 : st === 0 ? 0.85 : st > 1 ? 0.45 : 0.6) : P === 'average' ? 0.75 : P === 'good' ? 0.95 : 0; if (c < need) bad.push(`${nh}P ${P} s${st}.${sg} ${pc(c)}<${pc(need)}`); if (P === 'idle' && st + sg > 0 && c > 0) bad.push(`${nh}P idle clears s${st}.${sg} ${pc(c)}`); }
    } console.log(line);
  }
  for (const P of pols) console.log(`  ${P}: mean clear ${pc(tot[P].c)}, clean run ${(tot[P].t / 60).toFixed(1)} min, with retries ${((tot[P].t + tot[P].try) / 60).toFixed(1)} min`);
}
table('normal', 1, ['idle', 'novice', 'average', 'good']); table('normal', 4, ['novice', 'average', 'good']);
if (which === 'all') { table('easy', 1, ['novice', 'average', 'good']); table('hard', 1, ['novice', 'average', 'good']); table('easy', 4, ['novice', 'average']); table('hard', 4, ['novice', 'average', 'good']); }
console.log('\nperf ms/step (incl. policies)', (perf.ms / perf.n).toFixed(4), 'max enemies', perf.maxE, 'max bullets', perf.maxB); console.log(bad.length ? 'MISSED:\n  ' + bad.join('\n  ') : 'all balance targets met');
// ---- unit checks: perks, upgrades, remote owner, prediction, bot smoothness, lamps
{
  const ok = (n, c, x = '') => console.log((c ? 'ok   ' : 'FAIL ') + n, x);
  const two = (ca, cb, ups = [], d = 300) => { const s = createSim({ seed: 1 }); [ca, cb, 'koi', 'koi'].forEach((c, i) => s.setSeat(i, { char: c, bot: false })); for (const u of ups) s.addUpgrade(0, u); s.start(0, 1); const P = s.state.players; P[2].down = P[3].down = true; P[2].x = P[3].x = 1500; P[2].y = P[3].y = 60; P[0].x = 400; P[0].y = 400; P[1].x = 400 + d; P[1].y = 400; P[0].inv = P[1].inv = 99; return s; };
  const run = (s, n, f) => { for (let i = 0; i < n; i++) { for (let k = 0; k < 2; k++) s.setInput(k, { mx: 0.001, my: 0 }); if (f) f(i); s.step(DT); } return s.state; };
  const burn = (ca, u, d) => { const s = two(ca, 'koi', u, d), e = s.G.spawn('mothqueen', 550, 400, { hp: 1e5 }); e.arm = 1; e.x = 550; run(s, 30); return 1e5 - e.h; };
  const b0 = burn('koi', []); ok('fox hotter', burn('fox', []) > b0 * 1.15, (burn('fox', []) / b0).toFixed(2)); ok('fox close', burn('fox', [], 240) / burn('koi', [], 240) > 1.35); ok('thick', burn('koi', ['thick']) > b0 * 1.3, (burn('koi', ['thick']) / b0).toFixed(2));
  const th = (c, u, d) => run(two(c, 'koi', u, d), 2).threads.some(t => t.a === 0 && t.b === 1); ok('crane reach', th('crane', [], 590) && !th('koi', [], 590)); ok('long', th('koi', ['long'], 600) && !th('koi', [], 600)); ok('dragon hp / wax', two('dragon', 'koi').state.players[0].maxHp === 5 && two('koi', 'koi', ['wax']).state.players[0].hp === 5);
  const cd = (c, u) => { const s = two(c, 'koi', u); let n = 0; run(s, 200, i => { if (i === 2) s.setInput(0, { mx: 0, my: 0, dash: true }); if (i > 3 && s.state.players[0].cd > 0) n++; }); return n / 60; }; ok('koi/spring cooldown', cd('koi', []) < cd('fox', []) * 0.8 && cd('fox', ['spring']) < cd('fox', []) * 0.8, [cd('fox', []), cd('koi', []), cd('fox', ['spring'])].map(v => v.toFixed(2)).join('/'));
  { const s = two('fox', 'koi', ['trail', 'bell']); let tr = 0; s.G.bullet('ink', 830, 480, 0, 0, 11); run(s, 60, i => { if (i === 2) s.setInput(0, { mx: 1, my: 0, dash: true }); tr = Math.max(tr, s.state.trails.length); }); ok('trail + bell', tr === 1 && s.state.bullets.length === 0); }
  { const f = u => { const s = two('koi', 'koi', u), S = s.state; S.players[1].down = true; S.players[1].hp = 0; let n = 0; run(s, 400, () => { if (S.players[1].down) n++; }); return [n / 60, S.players[1].hp]; }, a = f([]), b = f(['ember']); ok('ember', b[0] < a[0] * 0.7 && b[1] === a[1] + 1, JSON.stringify([a, b])); }
  { const f = u => { const s = two('koi', 'koi', u); s.G.shard(550, 640, 0, 0); run(s, 80); return s.state.score.shards; }; ok('magnet', f(['magnet']) === 1 && f([]) === 0); }
  { const f = u => { const s = two('koi', 'koi', u); run(s, 2); s.G.cutThread(s.G.threads.find(t => t.live), 1, 1); run(s, 2); return s.state.threads.find(t => t.a === 0 && t.b === 1).cut; }; ok('knot', f(['knot']) === 0 && f([]) > 2); }
  { const s = two('koi', 'fox'); let c = 0; run(s, 40, i => { if (i === 2) s.setInput(0, { mx: 1, my: 0, dash: true }); if (i === 14) s.setInput(1, { mx: 0, my: 0, dash: true }); }); c = s.drain().filter(e => e.t === 'cross').length; ok('cross', c === 1); }
  { const s = createSim({ seed: 4 }); s.setSeat(0, { char: 'koi', bot: false }); s.start(0, 1); const pred = { ...s.state.players[0], ups: [] }; let far = 0; for (let i = 0; i < 1200; i++) { const q = { mx: Math.cos(i / 60), my: Math.sin(i / 47), dash: i % 130 < 6 }; const st = unpack(s.pack()); stepLocal(pred, q, DT, st); s.setInput(0, { ...q, x: pred.x, y: pred.y }); s.step(DT); far = Math.max(far, Math.hypot(pred.x - s.state.players[0].x, pred.y - s.state.players[0].y)); } ok('remote owner tracks prediction', far < 140 && s.state.stats[0].dash >= 8, `max gap ${far.toFixed(0)} px, dashes ${s.state.stats[0].dash}`); }
  { let flips = 0, n = 0, lampT = 0, lt = 0, lit = 0, all = 0, spd = 0; for (let st = 0; st < 3; st++) for (let sg = 0; sg < 4; sg++) { const s = mk(9, 'normal', 1, st), S = s.state, R = rng(5), h = human(0, POL.average, R); s.start(st, sg); const L = [0, 0, 0, 0].map(() => [0, 0]); while (S.seg === sg && !S.over) { s.setInput(0, h(S)); s.step(DT); n++; lt++; if (S.lamps.some(l => l.x > 0 && l.x < 1600)) lampT++; for (let i = 1; i < 4; i++) { const p = S.players[i]; if (p.dash || p.down) continue; const sp = Math.hypot(p.vx, p.vy); spd += sp; if (sp > 90 && p.vx * L[i][0] + p.vy * L[i][1] < 0) flips++; if (n % 6 === 0) L[i] = [p.vx, p.vy]; } } lit += S.score.lamps; all += S.score.lampsTotal; }
    console.log(`bots: sharp reversals ${(flips / n * 60 / 3).toFixed(2)}/s each, mean speed ${(spd / n / 3).toFixed(0)}; lamps on screen ${pc(lampT / lt)} of time, lit ${pc(lit / all)}`); }
}
// ---- fuzz + net
if (process.argv[4] !== 'quick') {
  let maxT = 0, nan = 0, bytes = 0, bn = 0, maxBytes = 0, diffs = 0, me = 0, mb = 0; const near = (a, b, tol, path) => { if (Math.abs(a - b) > tol && !(path.endsWith('.a'))) { diffs++; if (diffs < 6) console.log('pack diff', path, a, b); } };
  const cmp = (a, b, path) => { for (const k in b) { const x = a[k], y = b[k]; if (typeof y === 'number') near(x || 0, y, k === 'lookX' || k === 'dmg' || k === 'time' ? 1 : k === 'tired' || k === 'str' ? 0.011 : ['clearedAt', 'inv', 'cut'].includes(k) ? 0.06 : ['x', 'y', 'vx', 'vy', 'scroll', 'scrollV', 'r', 'w', 'lookY', 'x1', 'x2', 'y1', 'y2'].includes(k) ? 0.51 : 0.011, path + '.' + k); else if (y && typeof y === 'object') cmp(x, y, path + '.' + k); else if ((x ?? null) !== y && typeof y !== 'boolean') { diffs++; if (diffs < 6) console.log('pack diff', path, k, x, y); } else if (typeof y === 'boolean' && !!x !== y) diffs++; } };
  let stepMs = 0, stepN = 0;
  for (let s = 1; s <= 200; s++) {
    const R = rng(s * 977), sim = mk(s, ['easy', 'normal', 'hard'][s % 3], 1 + s % 4, s % 4), S = sim.state; sim.start(s % 4, (s >> 2) % sim.segCount(s % 4)); let segT = 0, key = '', prev = null, I = [0, 1, 2, 3].map(() => ({ mx: 0, my: 0 }));
    for (let f = 0; f < 60 * 165; f++) {
      if (R() < 0.05) { const i = (R() * 4) | 0; I[i] = { mx: R() * 2 - 1, my: R() * 2 - 1, dash: R() < 0.4 }; if (R() < 0.1) { I[i].x = R() * 1700; I[i].y = R() * 1000; } if (R() < 0.01) I[i].mx = NaN; }
      if (R() < 0.002) sim.setSeat((R() * 4) | 0, { bot: R() < 0.5, char: CHAR_IDS[(R() * 4) | 0], name: '玩家' + s }); for (let i = 0; i < 4; i++) sim.setInput(i, I[i]);
      const a = performance.now(); sim.step(DT); stepMs += performance.now() - a; stepN++; me = Math.max(me, S.enemies.length); mb = Math.max(mb, S.bullets.length); sim.drain();
      const kk = S.stage + '.' + S.seg; if (kk !== key) { key = kk; segT = 0; } segT += DT; maxT = Math.max(maxT, segT);
      if (f % 97 === 0) { const j = JSON.stringify(pack(S)); if (/null|NaN/.test(j)) nan++; bytes += j.length; bn++; maxBytes = Math.max(maxBytes, j.length); const u = unpack(JSON.parse(j)); cmp(S, u, 's'); if (prev) { const l = lerpState(prev, u, 0.5); if (JSON.stringify(l).includes('null,null')) nan++; for (const e of l.enemies) if (!Number.isFinite(e.x + e.a + e.r)) nan++; } prev = u; }
      if (S.over) { S.over === 'clear' ? sim.start(S.stage + 1, 0) : sim.start(S.over === 'victory' ? 0 : S.stage, S.over === 'victory' ? 0 : S.seg); key = ''; }
    }
  }
  const A = mk(3, 'normal', 1, 1), B = mk(3, 'normal', 1, 1); A.start(1, 3); B.start(1, 3); for (let i = 0; i < 1800; i++) { const q = { mx: Math.sin(i / 40), my: Math.cos(i / 55), dash: i % 100 < 5 }; A.setInput(0, q); B.setInput(0, q); A.step(DT); B.step(DT); }
  console.log(`\nfuzz 200x165s: NaN ${nan}, longest segment ${maxT.toFixed(0)}s, step ${(stepMs / stepN).toFixed(4)} ms, max enemies ${me}, bullets ${mb}, pack avg ${(bytes / bn) | 0} B max ${maxBytes} B, pack mismatches ${diffs}, deterministic ${JSON.stringify(A.pack()) === JSON.stringify(B.pack())}`);
}
