// Peer bookkeeping and message validation. Game rules live in flow.js.
export const VER = 1, TIMEOUT = 6000;
export const roomId = (code, gen) => 'qianguang-v1-' + code + (gen ? '-g' + gen : '');
export const hash = s => { let a = 2166136261, b = 5381; for (let i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 16777619); b = Math.imul(b, 33) ^ s.charCodeAt(i); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
const wide = c => c.codePointAt(0) > 0x2e7f ? 2 : 1;
export function cleanName(s) { // at most 6 full-width characters
  let o = '', w = 0; for (const c of String(s ?? '').replace(/[\p{C}\s<>]+/gu, ' ').trim()) { w += wide(c); if (w > 12) break; o += c; } return o.trim();
}
const num = (v, a, b) => typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : null;
const str = (v, n) => typeof v === 'string' && v.length <= n;
// client -> host. Returns a clean copy or null.
export function checkIn(m) {
  switch (m.t) {
    case 'hello': return Number.isInteger(m.v) && str(m.tok, 64) && m.tok.length >= 8 ? { t: 'hello', v: m.v, tok: m.tok, name: cleanName(m.name) } : null;
    case 'in': { const r = { t: 'in', n: num(m.n, 0, 1e9), x: num(m.x, -400, 2000), y: num(m.y, -200, 1100), mx: num(m.mx, -1, 1), my: num(m.my, -1, 1), d: num(m.d, 0, 1e9) }; for (const k in r) if (r[k] === null) return null; return r; }
    case 'act': return str(m.k, 10) && (m.v === undefined || m.v === null || str(m.v, 40) || Number.isFinite(m.v)) ? { t: 'act', k: m.k, v: m.v } : null;
    case 'ping': return Number.isFinite(m.k) ? { t: 'ping', k: m.k } : null;
    case 'bye': return { t: 'bye' };
  } return null;
}
// host -> client: shape check only (the host is authoritative)
export function checkOut(m) {
  switch (m.t) {
    case 'hi': return Number.isInteger(m.seat) && m.seat >= 0 && m.seat < 4 && Number.isInteger(m.gen) && okFlow(m.f);
    case 'flow': return okFlow(m.f);
    case 's': return Number.isFinite(m.n) && Number.isFinite(m.th) && m.s !== null && typeof m.s === 'object';
    case 'ev': return Array.isArray(m.e) && m.e.length < 400;
    case 'toast': return str(m.m, 60);
    case 'pong': return Number.isFinite(m.k);
    case 'no': return str(m.why, 10);
    case 'bye': return true;
  } return false;
}
const okFlow = f => !!f && typeof f === 'object' && str(f.scr, 12) && Array.isArray(f.seats) && f.seats.length === 4 && f.seats.every(s => s && str(s.char, 8) && str(s.name, 24));

export class HostNet {
  constructor(app) { this.app = app; this.ls = []; this.peers = new Set(); }
  listen(h) { this.ls.push(h); h.onConn(c => this.add(c)); }
  get remotes() { let n = 0; for (const p of this.peers) if (p.seat >= 0) n++; return n; }
  add(c) {
    if (this.peers.size > 12) return c.close();
    const p = { c, seat: -1, last: this.app.now, n: 0, win: 0, d: null, inN: -1 }; this.peers.add(p);
    c.bind({ msg: m => this.msg(p, m), close: () => this.drop(p, 'close') });
  }
  msg(p, m) {
    if (!this.peers.has(p)) return; const now = this.app.now; p.last = now;
    if (now - p.win > 1000) { p.win = now; p.n = 0; } if (++p.n > 240) return;
    m = checkIn(m); if (!m) return;
    if (m.t === 'hello') return this.app.hostHello(p, m);
    if (p.seat < 0) return;
    if (m.t === 'in') this.app.hostInput(p, m); else if (m.t === 'act') this.app.onAct(p.seat, m.k, m.v);
    else if (m.t === 'ping') p.c.send({ t: 'pong', k: m.k }, false); else if (m.t === 'bye') this.drop(p, 'bye');
  }
  drop(p, why) { if (!this.peers.delete(p)) return; p.c.close(); if (p.seat >= 0) this.app.hostLeft(p.seat, why); }
  cast(m, rel = true) { for (const p of this.peers) if (p.seat >= 0) p.c.send(m, rel); }
  tick(now) { for (const p of [...this.peers]) if (now - p.last > TIMEOUT) this.drop(p, 'timeout'); }
  grace(now) { for (const p of this.peers) p.last = Math.max(p.last, now - TIMEOUT + 3500); }
  close(bye) { if (bye) this.cast({ t: 'bye' }); for (const p of this.peers) p.c.close(); this.peers.clear(); for (const l of this.ls) l.close(); this.ls = []; }
}
