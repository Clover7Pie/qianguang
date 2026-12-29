// The game flow: one App per player. Host is authoritative over `flow` (screens) and the sim; clients mirror both.
import { CHAR_IDS, DIFFS, STAGES, UPGRADES, CUTS, TALK, FAIL, BOTNAME } from './shared/content.js';
import { VER, TIMEOUT, roomId, hash, cleanName, checkOut, HostNet } from './net/session.js';
import { joinAny } from './net/transport.js';
import { Input } from './ui/input.js';
import { UI } from './ui/ui.js';
import { drawApp } from './ui/screens.js';

const TICK = 1 / 60, LAG = 110, UPS = Object.keys(UPGRADES);
export const NAMES = ['糯米燈籠', '半價燈籠', '睡過頭的燈', '湯圓本人', '打烊小販', '漏風燈籠', '紙糊英雄', '省電模式', '燈謎苦手', '芝麻餡', '掛歪的燈', '特價中'];
export const ERR = {
  notfound: '找不到這間房。請朋友再唸一次房號。', full: '這間房已經有四個人了。', ver: '你和房主的版本不一樣，請都重新整理一次。',
  network: '連不上牽線的伺服器，請檢查網路。', timeout: '對方沒有回應，再試一次看看。', lost: '線斷了，接不回去。再加入一次試試。', host: '開房間失敗，請檢查網路後再試。',
};
const clone = o => JSON.parse(JSON.stringify(o));
const zScore = () => ({ shards: 0, lamps: 0, lampsTotal: 0, downs: 0, cross: 0, time: 0 }), zStat = () => ({ dmg: 0, lamps: 0, dash: 0, cross: 0, revives: 0, downs: 0 });
const zTot = () => ({ score: zScore(), stats: [0, 1, 2, 3].map(zStat) });
class Tracker { // works whether or not sim.start() resets its counters
  constructor() { this.last = null; }
  see(tot, st) {
    const L = this.last, add = (o, c, l) => { for (const k in o) { const v = +c?.[k] || 0, p = +l?.[k] || 0; o[k] += v >= p ? v - p : v; } };
    add(tot.score, st.score, L && L.score); for (let i = 0; i < 4; i++) add(tot.stats[i], st.stats?.[i], L && L.stats[i]);
    this.last = { score: { ...st.score }, stats: (st.stats || []).map(s => ({ ...s })) };
  }
}

export class App {
  constructor(env) {
    this.env = env; this.mods = env.mods; this.now = env.now || 0; this.rnd = env.rnd || Math.random;
    this.local = 'loading'; this.prog = 0; this.overlay = null; this.flow = null; this.role = 'none'; this.seat = -1; this.gen = 0;
    this.input = new Input(this); this.ui = new UI(this); this.toasts = []; this.bubbles = []; this.localAt = this.now;
    this.join = { code: '', busy: false, err: null }; this.epoch = 0; this.dashN = 0;
    const g = (k, d) => { try { return env.storage?.getItem('qg.' + k) ?? d; } catch { return d; } };
    this.set = { music: +g('music', 0.7), sfx: +g('sfx', 0.8), q: g('q', 'auto'), shake: g('shake', '1') === '1' };
    this.name = cleanName(g('name', '')) || NAMES[Math.floor(this.rnd() * NAMES.length)];
    this.tok = g('tok', '') || Array.from({ length: 4 }, () => Math.floor(this.rnd() * 2 ** 32).toString(36)).join('') + 'qg'; this.save('tok', this.tok); this.save('name', this.name);
  }
  save(k, v) { try { this.env.storage?.setItem('qg.' + k, String(v)); } catch { } }
  resetRigs() { if (this.primary) try { this.mods.frame.resetRigs?.(); } catch { } }
  setOpt(k, v) { this.set[k] = v; if (k === 'shake') this.mods.fx.raw?.setShake?.(v); this.save(k, k === 'shake' ? (v ? 1 : 0) : v); if (k === 'q') this.env.onQuality?.(v); this.mods.audio?.setVol?.({ music: this.set.music, sfx: this.set.sfx }); }
  setName(n) { n = cleanName(n); if (!n) return; this.name = n; this.save('name', n); if (this.flow) this.act('name', n); }
  get primary() { return this.env.primary ? this.env.primary() : true; }
  snd(id, o) { if (this.primary) try { this.mods.audio.sfx(id, o); } catch { } }
  toast(m, all) { this.toasts.push({ m, at: this.now }); if (this.toasts.length > 3) this.toasts.shift(); if (all && this.role === 'host') this.net.cast({ t: 'toast', m }); }
  go(scr) { this.local = scr; this.localAt = this.now; this.overlay = null; }
  scrT() { return Math.max(0, (this.now - this.scrAt) / 1000); }
  humans() { return this.flow ? this.flow.seats.filter(s => !s.bot).length : 0; }
  mine() { return this.flow?.seats[this.seat]; }

  // ---------- entering a room
  newFlow(code) {
    const me = CHAR_IDS[0];
    return { v: 0, gen: 0, scr: 'room', k: 1, el: 0, code, host: 0, diff: 'normal', seed: Math.floor(this.rnd() * 1e9), stage: 0, seg: 0, ups: [[], [], [], []], tot: zTot(), base: zTot(),
      seats: CHAR_IDS.map((c, i) => ({ char: c, bot: i > 0, name: i ? BOTNAME[c] : this.name, ready: false, th: i ? '' : hash(this.tok) })), char0: me };
  }
  beHost(flow, seat, gen) {
    this.net?.close?.(); this.net = new HostNet(this); this.role = 'host'; this.flow = flow; this.seat = seat; this.gen = flow.gen = gen; flow.host = seat; this.cli = null; this.rec = null;
    this.track = new Tracker(); this.sim = null; this.pend = null; this.scrAt = this.now - (flow.el || 0) * 1000; this.seen = flow.k; this.lineAt = this.now; this.resetView(); this.dirty = true; this.overlay = null;
  }
  resetView() { this.vs = null; this.snaps = []; this.me = null; this.evq = []; this.off = null; this.acc = 0; this.bubbles = []; }
  solo() { this.beHost(this.newFlow(null), 0, 0); }
  async open() {
    if (this.busyHost) return; this.busyHost = true; const ep = ++this.epoch;
    for (let i = 0; i < 6; i++) {
      const code = String(10000 + Math.floor(this.rnd() * 90000));
      try { const h = await this.env.transport.host(roomId(code, 0)); if (ep !== this.epoch) return h.close(); this.busyHost = false; this.beHost(this.newFlow(code), 0, 0); this.net.listen(h); this.baseOk = true; return; }
      catch (e) { if (e.type !== 'taken') break; }
    }
    if (ep === this.epoch) { this.busyHost = false; this.toast(ERR.host); this.snd('back'); }
  }
  async enter(code) {
    const J = this.join; if (J.busy) return; J.code = code; J.busy = true; J.err = null; const ep = ++this.epoch;
    let why;
    try { const { c, i } = await joinAny(this.env.transport, [0, 1, 2, 3].map(g => roomId(code, g))); if (ep !== this.epoch) return c.close(); this.attach(c, i); J.wait = this.now; return; }
    catch (e) { if (ep !== this.epoch) return; why = e.type; }
    J.busy = false; J.err = ERR[why] || ERR.network; this.snd('back');
  }
  cancelJoin() { this.epoch++; this.busyHost = false; this.join.busy = false; this.join.wait = 0; if (this.cli) { this.cli.close(); this.cli = null; } }
  attach(c, gen) { // client side of a connection
    if (this.cli) { const o = this.cli; this.cli = null; o.close(); }
    this.cli = c; this.tryGen = gen; this.cliLast = this.now; this.cliOk = false;
    c.bind({ msg: m => { if (this.cli !== c) return; this.cliLast = this.now; try { if (checkOut(m)) this.fromHost(m); } catch (e) { this.env.log?.(e); } }, close: () => { if (this.cli === c) this.lost(false); } });
    c.send({ t: 'hello', v: VER, tok: this.tok, name: this.name });
  }
  leave(msg) {
    this.epoch++; if (this.role === 'host') this.net.close(true); if (this.cli) { const c = this.cli; this.cli = null; c.send({ t: 'bye' }); c.close(); }
    this.role = 'none'; this.flow = null; this.net = null; this.sim = null; this.rec = null; this.seat = -1; this.baseOk = false; this.busyHost = false; this.join.busy = false; this.resetView(); this.go('title');
    if (msg) this.toast(msg);
  }

  // ---------- host: seats
  hostHello(p, m) {
    const no = why => { p.c.send({ t: 'no', why }); this.net.peers.delete(p); setTimeout(() => p.c.close(), 0); };
    if (m.v !== VER) return no('ver');
    const f = this.flow, th = hash(m.tok); let s = f.seats.findIndex(x => x.th === th), back = s >= 0;
    if (s === this.seat || (back && [...this.net.peers].some(q => q !== p && q.seat === s && this.now - q.last < 1500))) { s = -1; back = false; } // same browser, two tabs
    if (s < 0) s = f.seats.findIndex((x, i) => x.bot && !x.th && i !== this.seat);
    if (s < 0) s = f.seats.findIndex((x, i) => x.bot && i !== this.seat);
    if (s < 0) return no('full');
    for (const q of [...this.net.peers]) if (q !== p && q.seat === s) { this.net.peers.delete(q); q.c.close(); }
    p.seat = s; p.d = null; const seat = f.seats[s]; Object.assign(seat, { bot: false, th, name: m.name || '無名燈籠', ready: false });
    if (f.scr === 'upgrade' && !back && f.picks[s] === null) f.offers[s] = this.offer(s);
    this.seatSim(s); f.el = this.scrT(); f.v++;
    p.c.send({ t: 'hi', seat: s, gen: this.gen, f }); this.dirty = true; this.toast(back ? `${seat.name}回來了` : `${seat.name}牽上線了`, true); this.snd('join');
  }
  hostLeft(s, why) {
    const x = this.flow.seats[s], n = x.name; Object.assign(x, { bot: true, ready: false, name: BOTNAME[x.char] }); if (this.flow.scr === 'room' && why === 'bye') x.th = '';
    this.seatSim(s); this.dirty = true; this.toast(why === 'bye' ? `${n}先回家了` : `${n}斷線了，燈籠先自己飛`, true); this.snd('leave');
  }
  seatSim(s) { if (this.sim) { const x = this.flow.seats[s]; this.sim.setSeat(s, { char: x.char, bot: x.bot, name: x.name }); } }
  hostInput(p, m) {
    if (m.n <= p.inN) return; p.inN = m.n; const dash = p.d !== null && m.d > p.d; p.d = Math.max(p.d ?? 0, m.d);
    if (this.sim && this.flow.scr === 'play') this.sim.setInput(p.seat, { mx: m.mx, my: m.my, x: m.x, y: m.y, dash });
  }
  act(k, v) { if (this.role === 'host') this.onAct(this.seat, k, v); else if (this.cli) this.cli.send({ t: 'act', k, v }); }
  onAct(s, k, v) {
    const f = this.flow, me = f.seats[s], host = s === this.seat; if (!me) return;
    if (k === 'name') { const n = cleanName(v); if (n && n !== me.name) { me.name = n; this.seatSim(s); this.dirty = true; } }
    else if (k === 'char' && f.scr === 'room' && !me.ready) {
      const d = v < 0 ? 3 : 1; let c = CHAR_IDS.indexOf(me.char);
      for (let i = 0; i < 3; i++) { c = (c + d) % 4; const o = f.seats.find(x => x.char === CHAR_IDS[c]); if (o.bot || !o.ready) { o.char = me.char; if (o.bot) o.name = BOTNAME[o.char]; me.char = CHAR_IDS[c]; this.dirty = true; return; } }
    }
    else if (k === 'ready' && f.scr === 'room') { me.ready = !me.ready; this.dirty = true; }
    else if (k === 'diff' && host && f.scr === 'room' && DIFFS[v]) { f.diff = v; this.dirty = true; }
    else if (k === 'start' && host && f.scr === 'room') this.begin();
    else if (k === 'pick' && f.scr === 'upgrade' && f.picks[s] === null && f.offers[s].includes(v)) { f.picks[s] = v; this.dirty = true; }
    else if (k === 'skip' && host && f.scr === 'cut') this.cutEnd();
    else if (k === 'next') {
      if (f.scr === 'cut') { if (v === f.cut.i) { if (f.cut.i + 1 < CUTS[f.cut.id].lines.length) { f.cut.i++; this.cutAt = this.now; this.dirty = true; } else this.cutEnd(); } }
      else if (f.scr === 'fail') { if (this.scrT() > 0.8) this.play(); }
      else if (f.scr === 'clear') { if (this.scrT() > 1) { me.ready = true; this.dirty = true; if (f.seats.every(x => x.bot || x.ready)) this.toUpgrade(); } }
      else if (f.scr === 'results') { if (this.scrT() > 1.5) this.scr('credits'); }
      else if (f.scr === 'credits' && host) this.backToRoom();
    }
  }
  // ---------- host: screens
  scr(name, x) { const f = this.flow; Object.assign(f, x, { scr: name, k: f.k + 1, el: 0 }); f.seats.forEach(s => s.ready = false); this.scrAt = this.cutAt = this.now; this.pend = null; this.dirty = true; }
  begin() { const f = this.flow; Object.assign(f, { stage: 0, seg: 0, ups: [[], [], [], []], tot: zTot(), base: zTot(), seed: Math.floor(this.rnd() * 1e9) }); this.sim = null; this.track = new Tracker(); this.cut('prologue'); }
  cut(id) { this.scr('cut', { cut: { id, i: 0 } }); }
  cutEnd() { const id = this.flow.cut.id; if (id === 'ending') this.scr('results'); else if (id === 'bossIntro') this.play(); else this.card(id === 'prologue' ? 0 : +id.slice(5)); }
  card(stage) { const f = this.flow; this.scr('card', { stage, seg: 0, base: clone(f.tot) }); }
  play() {
    const f = this.flow;
    if (!this.sim) { this.sim = this.mods.sim.createSim({ seed: f.seed, difficulty: f.diff }); for (let i = 0; i < 4; i++) { this.seatSim(i); f.ups[i].forEach(u => this.sim.addUpgrade(i, u)); } this.track = new Tracker(); }
    this.scr('play'); this.sim.start(f.stage, f.seg); this.sim.drain(); this.vs = this.sim.state; this.track.see(zTot(), this.sim.state); this.acc = 0; this.bubbles = []; this.resetRigs();
  }
  offer(s) { const a = UPS.filter(u => !this.flow.ups[s].includes(u)); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, 3); }
  toUpgrade() { this.scr('upgrade', { offers: [0, 1, 2, 3].map(i => this.offer(i)), picks: [null, null, null, null] }); this.botPick = [0, 1, 2, 3].map(() => 1.5 + this.rnd() * 3); this.pickEnd = 0; }
  backToRoom() { this.sim = null; this.scr('room', { stage: 0, seg: 0 }); if (!this.flow.code) this.leave(); }
  hostTick(dt) {
    const f = this.flow, T = this.scrT();
    if (this.paused) { this.scrAt += dt * 1000; this.cutAt += dt * 1000; return; }
    if (this.pend && this.now >= this.pend.at) { const p = this.pend; this.pend = null; p.fn(); return; }
    if (f.scr === 'cut') { const L = CUTS[f.cut.id].lines[f.cut.i]; if (this.now - this.cutAt > 9000 + L.text.length * 150) this.onAct(this.seat, 'next', f.cut.i); }
    else if (f.scr === 'card') { if (T > 3.8) f.stage === 3 ? this.cut('bossIntro') : this.play(); }
    else if (f.scr === 'clear') { if (T > 14) this.toUpgrade(); }
    else if (f.scr === 'fail') { if (T > 4) this.play(); }
    else if (f.scr === 'upgrade') {
      this.botPick ||= [2, 2, 2, 2];
      for (let i = 0; i < 4; i++) if (f.picks[i] === null && (T > 25 || (f.seats[i].bot && T > this.botPick[i]))) { f.picks[i] = f.offers[i][Math.floor(this.rnd() * f.offers[i].length)]; this.dirty = true; }
      if (f.picks.every(p => p !== null)) { this.pickEnd ||= this.now; if (this.now - this.pickEnd > 1600) { f.picks.forEach((p, i) => { f.ups[i].push(p); this.sim?.addUpgrade(i, p); }); this.pickEnd = 0; this.cut('after' + (f.stage + 1)); } }
    }
    else if (f.scr === 'play') this.stepSim(dt);
  }
  stepSim(dt) {
    const f = this.flow, sim = this.sim; this.acc = Math.min(this.acc + dt, 0.5);
    while (this.acc >= TICK) {
      this.acc -= TICK; const me = sim.state.players?.find(p => p.slot === this.seat), i = this.input.steer(me);
      sim.setInput(this.seat, { mx: i.mx, my: i.my, dash: this.input.takeDash() }); sim.step(TICK);
      for (const e of sim.drain()) {
        this.evOut.push(e); this.evq.push({ at: 0, e });
        if (e.t === 'segment') { f.seg = sim.state.seg; f.tot = clone(f.tot); this.dirty = true; }
        else if (this.pend) continue;
        else if (e.t === 'stageClear' && f.stage < 3) this.pend = { at: this.now + 1800, fn: () => this.scr('clear') };
        else if (e.t === 'victory' || (e.t === 'stageClear' && f.stage === 3)) this.pend = { at: this.now + 3200, fn: () => this.cut('ending') };
        else if (e.t === 'teamDown') this.pend = { at: this.now + 1300, fn: () => { f.seg = sim.state.seg; this.scr('fail', { fi: Math.floor(this.rnd() * FAIL.length) }); } };
      }
    }
    f.seg = sim.state.seg; this.track.see(f.tot, sim.state); this.vs = sim.state;
  }

  // ---------- client
  fromHost(m) {
    if (m.t === 'no') { const w = ERR[m.why] || ERR.network; if (this.rec) return; this.cancelJoin(); if (this.flow) this.leave(w); else { this.join.err = w; this.snd('back'); } return; }
    if (m.t === 'hi') {
      this.role = 'client'; this.seat = m.seat; this.gen = m.gen; this.cliOk = true; this.join.busy = false; this.join.wait = 0; this.net = null; this.sim = null;
      if (this.rec) this.toast('線接回來了'); this.rec = null; this.resetView(); this.overlay = null; this.takeFlow(m.f, true); this.lastSnap = -1; return;
    }
    if (!this.cliOk) return;
    if (m.t === 'flow') this.takeFlow(m.f);
    else if (m.t === 's') { if (m.n <= this.lastSnap) return; this.lastSnap = m.n; const o = this.now - m.th; this.off = this.off === null || o < this.off ? o : this.off + Math.min(0.4, (o - this.off) * 0.02); this.snaps.push({ th: m.th, k: m.k, s: this.mods.sim.unpack(m.s) }); if (this.snaps.length > 30) this.snaps.shift(); }
    else if (m.t === 'ev') for (const e of m.e) e && typeof e.t === 'string' && this.evq.push({ at: this.now + 80, e });
    else if (m.t === 'toast') { this.toast(m.m); this.snd(m.m.endsWith('了') && !/斷線|回家/.test(m.m) ? 'join' : 'leave'); }
    else if (m.t === 'pong') this.rtt = this.now - m.k;
    else if (m.t === 'bye') this.lost(true);
  }
  takeFlow(f, first) {
    if (!first && f.v <= this.flow.v) return; const nk = first || f.k !== this.flow.k, nl = nk || (f.cut && f.cut.i !== this.flow.cut?.i); this.flow = f;
    if (nk) { this.scrAt = this.now - (f.el || 0) * 1000; if (f.scr === 'play') { this.resetView(); this.resetRigs(); } } if (nl) this.lineAt = this.now;
  }
  clientTick(dt) {
    if (this.rec) return this.tickRecover();
    if (this.now - this.cliLast > TIMEOUT) return this.lost(false);
    if (this.now - (this.pingAt || 0) > 1000) { this.pingAt = this.now; this.cli.send({ t: 'ping', k: this.now }, false); }
    const f = this.flow; if (f.scr !== 'play') return;
    while (this.snaps.length && this.snaps[0].k !== f.k) this.snaps.shift();
    const S = this.snaps; if (!S.length) return;
    const rt = this.now - this.off - LAG; while (S.length > 2 && S[1].th <= rt) S.shift();
    const a = S[0], b = S[1]; let st = a.s;
    if (b && rt > a.th) st = this.mods.sim.lerpState(a.s, b.s, Math.min(1, (rt - a.th) / Math.max(1, b.th - a.th)));
    const sp = S[S.length - 1].s.players.find(p => p.slot === this.seat); f.seg = S[S.length - 1].s.seg ?? f.seg;
    if (sp) {
      if (!this.me) { this.me = { ...sp }; this.far = 0; }
      const me = this.me; for (const k of ['hp', 'maxHp', 'down', 'revive', 'inv', 'hurt', 'ups', 'char', 'name', 'bot', 'slot']) me[k] = sp[k];
      this.acc = Math.min(this.acc + dt, 0.25); const i = this.input.steer(me);
      while (this.acc >= TICK) {
        this.acc -= TICK; const dash = this.input.takeDash(); if (dash && !sp.down) this.dashN++;
        if (sp.down) { me.x += (sp.x - me.x) * 0.2; me.y += (sp.y - me.y) * 0.2; me.vx = sp.vx; me.vy = sp.vy; me.dash = 0; }
        else this.mods.sim.stepLocal(me, { mx: i.mx, my: i.my, dash }, TICK, st);
      }
      const d = Math.hypot(me.x - sp.x, me.y - sp.y); this.far = d > 300 ? this.far + dt : 0; if (this.far > 0.5) { me.x = sp.x; me.y = sp.y; this.far = 0; }
      st = { ...st, players: st.players.map(p => p.slot === this.seat ? me : p) };
      if (this.now - (this.inAt || 0) >= 33) { this.inAt = this.now; this.inN = (this.inN || 0) + 1; this.cli.send({ t: 'in', n: this.inN, x: Math.round(me.x * 10) / 10, y: Math.round(me.y * 10) / 10, mx: +i.mx.toFixed(2), my: +i.my.toFixed(2), d: this.dashN }, false); }
    }
    this.vs = st;
  }
  // ---------- losing the host: reconnect, or the lowest remaining seat takes over
  lost(bye) {
    const c = this.cli; this.cli = null; if (c) c.close();
    if (this.role !== 'client') { if (this.join.busy) { this.join.busy = false; this.join.wait = 0; this.join.err = ERR.timeout; } return; }
    this.rec = { t0: this.now, bye, n: 0, busy: false, next: 0, gen: this.gen }; this.epoch++; this.cliOk = false;
  }
  tickRecover() {
    const R = this.rec, el = (this.now - R.t0) / 1000, ep = this.epoch, f = this.flow;
    if (this.cli) { if (this.now - this.cliLast > 4000) { const c = this.cli; this.cli = null; c.close(); } return; }
    if (R.busy || this.now < R.next) return;
    if (el > 50) return this.leave(ERR.lost);
    const rank = f.seats.map((s, i) => i).filter(i => !f.seats[i].bot && i !== f.host).indexOf(this.seat);
    R.busy = true; const done = () => { R.busy = false; R.next = this.now + 600; };
    if ((R.bye || R.n >= 1) && el >= (rank ? 3 + rank * 6 : 0)) {
      this.env.transport.host(roomId(f.code, R.gen + 1)).then(h => { if (ep !== this.epoch || this.rec !== R) return h.close(); this.takeOver(h, R.gen + 1); }, () => { if (this.rec === R) this.tryJoin(R, [R.gen + 1], ep).finally(done); });
      R.n++; return;
    }
    R.n++; this.tryJoin(R, R.bye ? [R.gen + 1] : [R.gen, R.gen + 1], ep).finally(done);
  }
  tryJoin(R, gs, ep) { return joinAny(this.env.transport, gs.map(g => roomId(this.flow.code, g)), 4500).then(({ c, i }) => { if (ep !== this.epoch || this.rec !== R) return c.close(); this.attach(c, gs[i]); }, () => { }); }
  takeOver(h, gen) {
    const f = clone(this.flow), was = f.seats[f.host]?.name; f.seats.forEach((s, i) => { if (i !== this.seat && !s.bot) { s.bot = true; s.ready = false; s.name = BOTNAME[s.char]; } }); f.el = this.scrT(); f.k++;
    this.beHost(f, this.seat, gen); this.net.listen(h); this.baseOk = false; this.baseAt = this.now + 4000;
    this.toast(`${was || '房主'}離開了，換你提燈`); if (f.scr === 'play') this.play(); if (f.scr === 'upgrade') this.pickEnd = 0;
    this.cutAt = this.now;
  }
  claimBase() { // also answer to the original code again, so new friends can still use it
    this.baseAt = this.now + 9000; const n = this.net; this.env.transport.host(roomId(this.flow.code, 0)).then(h => { if (this.net === n && n) { n.listen(h); this.baseOk = true; } else h.close(); }, () => { });
  }
  async zombie() { // this tab slept, the others moved on: follow them
    if (this.zom) return; this.zom = true; const n = this.net, ep = this.epoch;
    try { const c = await this.env.transport.join(roomId(this.flow.code, this.gen + 1)); if (this.net !== n || ep !== this.epoch) c.close(); else { n.close(false); this.net = null; this.role = 'client'; this.rec = { t0: this.now, bye: true, n: 0, busy: false, next: 0, gen: this.gen }; this.attach(c, this.gen + 1); } } catch { }
    this.zom = false;
  }

  // ---------- clock
  tick(now) {
    let dt = (now - this.now) / 1000; if (dt <= 0) return; this.now = now; this.evOut = [];
    if (dt > 3) { this.net?.grace?.(now); this.cliLast = Math.max(this.cliLast || 0, now - TIMEOUT + 3500); if (this.role === 'host' && this.flow.code) this.sleptAt = now; dt = 0.05; }
    if (this.join.busy && this.join.wait && now - this.join.wait > 7000) { this.cancelJoin(); this.join.err = ERR.timeout; }
    if (this.role === 'host') {
      this.paused = this.humans() === 1 && (!!this.overlay || !!this.env.hidden?.()); const had = this.net.remotes;
      this.net.tick(now); if (this.sleptAt && had && !this.net.remotes) { this.sleptAt = 0; this.zombie(); }
      this.hostTick(dt); if (this.role !== 'host') return;
      if (this.flow.code && !this.baseOk && now > this.baseAt) this.claimBase();
      const f = this.flow; if (f.k !== this.seen || f.cut?.i !== this.seenLine) { this.seen = f.k; this.seenLine = f.cut?.i; this.lineAt = now; }
      if (this.evOut.length) (this.evNet ||= []).push(...this.evOut);
      if (this.dirty) { this.dirty = false; f.v++; f.el = +this.scrT().toFixed(2); this.net.cast({ t: 'flow', f }); }
      if (now - (this.snapAt || 0) >= 49) {
        this.snapAt = now; const any = this.net.remotes > 0; if (any && this.evNet?.length) this.net.cast({ t: 'ev', e: this.evNet }); this.evNet = [];
        if (any && f.scr === 'play' && this.sim) { this.snapN = (this.snapN || 0) + 1; this.net.cast({ t: 's', n: this.snapN, k: f.k, th: Math.round(now), s: this.sim.pack() }, false); }
      }
    } else if (this.role === 'client') this.clientTick(dt);
    this.runEvents();
  }
  runEvents() {
    const q = this.evq; if (!q || !q.length) return; let n = 0; const on = this.primary, last = this.sfxAt ||= {};
    for (; n < q.length && q[n].at <= this.now; n++) {
      const e = q[n].e;
      if (e.t === 'talk' && TALK[e.key]) { this.bubbles.push({ who: TALK[e.key][0], text: TALK[e.key][1], at: 0 }); if (this.bubbles.length > 3) this.bubbles.shift(); }
      if (e.t === 'hurt' && e.slot === this.seat && on) this.env.vibrate?.(40);
      if (!on) continue;
      try { this.mods.fx?.event?.(e, this.vs); } catch (x) { this.env.log?.(x); }
      if (e.t !== 'talk' && e.t !== 'segment' && !(this.now - (last[e.t] || -1e9) < 45)) { last[e.t] = this.now; this.snd(e.t === 'stageClear' ? 'win' : e.t, { pan: Number.isFinite(e.x) ? Math.max(-0.8, Math.min(0.8, (e.x - 800) / 1000)) : 0 }); }
    }
    q.splice(0, n);
  }
  musicId() {
    const f = this.flow; if (!f) return this.local === 'loading' ? null : 'title';
    if (f.scr === 'room') return 'title'; if (f.scr === 'cut') return f.cut.id === 'bossIntro' ? 'boss' : CUTS[f.cut.id].scene; if (f.scr === 'results' || f.scr === 'credits') return 'ending';
    return f.scr === 'play' && this.vs?.boss?.phase === 3 ? 'boss3' : STAGES[f.stage].id;
  }
  draw(ctx, view, ins) {
    if (this.primary) { const m = this.musicId(); if (m !== this.mus) { this.mus = m; try { this.mods.audio.music(m, { fade: 1.2 }); } catch { } } const r = this.flow?.scr === 'play' && (this.vs?.rain || 0) > 0.1; if (r !== this.rainOn) { this.rainOn = r; try { this.mods.audio.loop('rain', r); } catch { } } }
    drawApp(this, ctx, view, ins);
  }
}
