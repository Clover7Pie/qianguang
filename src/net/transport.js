// Transports. Interface: t.host(id) -> Promise<{id,onConn(cb),close()}>, t.join(id) -> Promise<Conn>, rejects with {type:'taken'|'notfound'|'network'|'timeout'}
export class Conn {
  constructor() { this.h = null; this.buf = []; this.closed = false; }
  bind(h) { this.h = h; const b = this.buf; this.buf = []; for (const m of b) h.msg(m); if (this.closed) h.close(); }
  _msg(s) {
    if (typeof s !== 'string' || s.length > 60000) return;
    let o; try { o = JSON.parse(s); } catch { return; }
    if (!o || typeof o !== 'object' || typeof o.t !== 'string') return;
    this.h ? this.h.msg(o) : this.buf.length < 200 && this.buf.push(o);
  }
  _close() { if (this.closed) return; this.closed = true; this.h && this.h.close(); }
}
const err = type => Object.assign(new Error(type), { type });

// first id that answers wins; asks all at once because an unknown id takes the signalling server ~5 s to refuse
export function joinAny(t, ids, ms) {
  return new Promise((res, rej) => { let left = ids.length, won = false, why = 'notfound'; ids.forEach((id, i) => t.join(id, ms).then(c => { if (won) return c.close(); won = true; res({ c, i }); }, e => { if (e.type === 'network') why = 'network'; else if (e.type === 'timeout' && why !== 'network') why = 'timeout'; if (!--left && !won) rej(err(why)); })); });
}

// ---------- in-memory network with latency, jitter and loss (tests)
export class LoopNet {
  constructor({ lat = 45, jit = 20, loss = 0.05, rnd = Math.random } = {}) { Object.assign(this, { lat, jit, loss, rnd, now: 0, hosts: new Map(), q: [], bytes: 0, msgs: 0, dead: new Set() }); }
  at(ms, fn) { this.q.push({ at: this.now + ms, n: this.msgs++, fn }); }
  pump(now) {
    this.now = now;
    for (;;) { let b = -1; for (let i = 0; i < this.q.length; i++) if (this.q[i].at <= now && (b < 0 || this.q[i].at < this.q[b].at || (this.q[i].at === this.q[b].at && this.q[i].n < this.q[b].n))) b = i; if (b < 0) break; this.q.splice(b, 1)[0].fn(); }
  }
  kill(owner) { this.dead.add(owner); for (const [k, h] of this.hosts) if (h.owner === owner) this.at(1500, () => this.hosts.get(k) === h && this.hosts.delete(k)); }
  endpoint(owner) {
    const N = this, alive = () => !N.dead.has(owner);
    class LC extends Conn {
      send(o, rel = true) {
        const p = this.peer; if (this.closed || !p || !alive()) return;
        const s = JSON.stringify(o); N.bytes += s.length;
        if (!rel && N.rnd() < N.loss) return;
        let d = N.lat + N.rnd() * N.jit; if (rel) { this.la = Math.max(this.la || 0, N.now + d); d = this.la - N.now; }
        N.at(d, () => !N.dead.has(p.owner) && !p.closed && p._msg(s));
      }
      close() { if (this.closed) return; const p = this.peer; this.closed = true; if (alive()) N.at(Math.max(N.lat, (this.la || 0) - N.now + 1), () => !N.dead.has(p.owner) && p._close()); }
    }
    LC.prototype.owner = owner;
    return {
      LC,
      host: id => new Promise((res, rej) => N.at(N.lat * 2, () => {
        if (!alive()) return; if (N.hosts.has(id)) return rej(err('taken'));
        const h = { id, owner, LC, cb: null, onConn(f) { this.cb = f; }, close() { if (N.hosts.get(id) === h) N.hosts.delete(id); } };
        N.hosts.set(id, h); res(h);
      })),
      join: id => new Promise((res, rej) => N.at(N.lat * 3, () => {
        const h = N.hosts.get(id); if (!h) return rej(err('notfound'));
        if (N.dead.has(h.owner)) return N.at(3000, () => rej(err('timeout')));
        const a = new LC(), b = new h.LC(); a.peer = b; b.peer = a; h.cb && h.cb(b); res(a);
      })),
      close() {},
    };
  }
}

// ---------- PeerJS (WebRTC). One reliable PeerJS connection plus a negotiated unreliable channel on the same RTCPeerConnection.
class PC extends Conn {
  constructor(dc) {
    super(); this.dc = dc;
    dc.on('data', d => this._msg(d)); dc.on('close', () => this._close()); dc.on('error', () => {});
    try {
      this.u = dc.peerConnection.createDataChannel('u', { negotiated: true, id: 100, ordered: false, maxRetransmits: 0 });
      this.u.onmessage = e => this._msg(e.data); this.u.onerror = () => {};
    } catch { this.u = null; }
  }
  send(o, rel = true) {
    if (this.closed) return; const s = JSON.stringify(o);
    try {
      if (!rel && this.u && this.u.readyState === 'open') { if (this.u.bufferedAmount < 24000) this.u.send(s); return; }
      if (!rel && this.dc.dataChannel && this.dc.dataChannel.bufferedAmount > 24000) return;
      if (this.dc.open) this.dc.send(s);
    } catch { /* closing */ }
  }
  close() { if (this.closed) return; this.closed = true; setTimeout(() => { try { this.dc.close(); } catch { } }, 250); }
}
export function peerTransport({ ph = null, load = () => import('peerjs'), extra = {} } = {}) {
  const opts = { debug: 0, ...extra };
  if (ph) { const [h, p] = ph.split(':'); Object.assign(opts, { host: h, port: +p || 9000, path: '/', secure: false }); }
  const make = async id => { const m = await load(); const Peer = m.Peer || (m.default && (m.default.Peer || m.default)); return id ? new Peer(id, opts) : new Peer(opts); };
  const revive = p => p.on('disconnected', () => { if (!p.destroyed) setTimeout(() => { try { !p.destroyed && p.disconnected && p.reconnect(); } catch { } }, 1200); });
  const kind = e => ({ 'unavailable-id': 'taken', 'peer-unavailable': 'notfound' })[e && e.type] || 'network';
  let cp = null;
  let opening = null; const client = () => opening ||= open1().finally(() => opening = null);
  const open1 = async () => {
    if (cp && !cp.destroyed && cp.open) return cp;
    if (cp) try { cp.destroy(); } catch { }
    const p = cp = await make();
    await new Promise((res, rej) => { const to = setTimeout(() => rej(err('network')), 9000); p.on('open', () => { clearTimeout(to); res(); }); p.on('error', e => { clearTimeout(to); rej(err(kind(e))); }); });
    revive(p); return p;
  };
  return {
    async host(id) {
      const p = await make(id);
      return new Promise((res, rej) => {
        let ok = false, cb = null; const to = setTimeout(() => { if (!ok) { p.destroy(); rej(err('network')); } }, 10000);
        p.on('open', () => { if (ok) return; ok = true; clearTimeout(to); res({ id, onConn(f) { cb = f; }, close() { setTimeout(() => { try { p.destroy(); } catch { } }, 300); } }); });
        p.on('error', e => { if (!ok) { clearTimeout(to); try { p.destroy(); } catch { } rej(err(kind(e))); } });
        p.on('connection', d => d.on('open', () => { const c = new PC(d); cb ? cb(c) : c.close(); }));
        revive(p);
      });
    },
    async join(id, ms = 9000) {
      const p = await client();
      return new Promise((res, rej) => {
        const d = p.connect(id, { reliable: true, serialization: 'raw' }); if (!d) return rej(err('network'));
        const done = (f, v) => { clearTimeout(to); p.off('error', onErr); f(v); };
        const to = setTimeout(() => { try { d.close(); } catch { } done(rej, err('timeout')); }, ms);
        const onErr = e => { if (e.type === 'peer-unavailable' ? String(e.message).trim().endsWith(id) : true) done(rej, err(kind(e))); };
        p.on('error', onErr); d.on('open', () => done(res, new PC(d)));
      });
    },
    close() { const p = cp; cp = null; if (p) setTimeout(() => { try { p.destroy(); } catch { } }, 400); },
  };
}
