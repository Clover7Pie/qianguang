// Immediate-mode widgets: hover, press, focus; mouse, touch and keyboard behave the same.
import * as k from './kit.js';
export class UI {
  constructor(app) { this.app = app; this.prev = []; this.list = []; this.st = new Map(); this.focus = null; this.active = null; this.clicked = null; this.drag = null; this.esc = false; this.layer = 0; this.tap = false; this.scr = ''; }
  hit(x, y) { let top = 0; for (const w of this.prev) top = Math.max(top, w.layer); for (let i = this.prev.length - 1; i >= 0; i--) { const w = this.prev[i]; if (w.layer === top && x >= w.x && x <= w.x + w.w && y >= w.y && y <= w.y + w.h) return w; } return null; }
  over(x, y) { return !!this.hit(x, y); }
  begin(ctx, now, scr) {
    this.ctx = ctx; this.dt = Math.min(.1, (now - (this.now ?? now)) / 1000); this.now = now; this.list = []; this.clicked = null; this.esc = false; this.tap = false; this.slide = null; this.layer = 0; this.typed = [];
    if (scr !== this.scr) { this.scr = scr; this.focus = null; this.active = null; this.prev = []; this.app.input.q.length = 0; this.scrAt = now; this.st.clear(); }
    const I = this.app.input, playing = I.playing;
    for (const e of I.q) {
      if (e.p === 'down') { const w = this.hit(e.x, e.y); this.active = w ? { id: w.id, ptr: e.id } : null; this.focus = null; if (!w) this.bg = e.id; else if (w.slider) this.slide = { id: w.id, x: e.x }; }
      else if (e.p === 'move') { if (this.active?.ptr === e.id) { const w = this.prev.find(q => q.id === this.active.id); if (w?.slider) this.slide = { id: w.id, x: e.x }; } }
      else if (e.p === 'up') { if (this.active?.ptr === e.id) { const w = this.hit(e.x, e.y); if (w && w.id === this.active.id && !w.slider) this.clicked = w.id; this.active = null; } else if (this.bg === e.id) this.tap = true; this.bg = null; }
      else if (e.p === 'cancel') this.active = null;
      else if (e.k) this.key(e.k, playing);
    }
    I.q.length = 0; this.hot = I.touch ? null : this.hit(I.mouse.x, I.mouse.y)?.id ?? null;
  }
  key(c, playing) {
    const dg = /^(?:Digit|Numpad)(\d)$/.exec(c); if (dg || c === 'Backspace') { this.typed.push(dg ? dg[1] : '<'); return; }
    if (c === 'Escape' || c === 'KeyP') { this.esc = true; return; } if (playing) return;
    let top = 0; for (const w of this.prev) top = Math.max(top, w.layer); const L = this.prev.filter(w => w.layer === top && !w.off), cur = L.find(w => w.id === this.focus);
    if (c === 'Enter' || c === 'Space') { const w = cur || L.find(q => q.primary); if (w) this.clicked = w.id; else this.tap = true; return; }
    if (c === 'Tab') { this.focus = L.length ? L[(L.indexOf(cur) + 1) % L.length].id : null; return; }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[c]; if (!d || !L.length) return;
    if (!cur) { this.focus = (L.find(q => q.primary) || L[0]).id; return; }
    if (cur.slider && d[0]) { this.slide = { id: cur.id, step: d[0] }; return; }
    const cx = cur.x + cur.w / 2, cy = cur.y + cur.h / 2; let best = null, bs = 1e9;
    for (const w of L) { if (w === cur) continue; const dx = w.x + w.w / 2 - cx, dy = w.y + w.h / 2 - cy, a = dx * d[0] + dy * d[1], b = Math.abs(dx * d[1]) + Math.abs(dy * d[0]); if (a < 8) continue; const s = a + b * 2.2; if (s < bs) { bs = s; best = w; } }
    if (best) { this.focus = best.id; this.app.snd('ui', { vol: .5 }); }
  }
  // registers a widget; returns {click, hov 0..1, prs 0..1, foc}
  w(id, x, y, w, h, o = {}) {
    if (o.layer === undefined) o.layer = this.layer; this.list.push({ id, x, y, w, h, ...o });
    let s = this.st.get(id); if (!s) this.st.set(id, s = { hov: 0, prs: 0 }); const foc = this.focus === id, hov = (this.hot === id || foc) && !o.off, prs = this.active?.id === id && !o.off, q = Math.min(1, this.dt * 14);
    s.hov += ((hov ? 1 : 0) - s.hov) * q; s.prs += ((prs ? 1 : 0) - s.prs) * Math.min(1, this.dt * 26);
    const click = this.clicked === id; if (click) this.app.snd(o.snd || (o.off ? 'back' : 'ok')); return { click: click && !o.off, no: click && o.off, hov: s.hov, prs: s.prs, foc };
  }
  end() { this.prev = this.list; if (this.focus && !this.list.some(w => w.id === this.focus)) this.focus = null; }
  // paper button. kind: 'red' | 'paper' | 'ink'
  button(id, x, y, w, h, label, { kind = 'paper', shape = 'tag', size = 40, sub, off = false, primary = false, snd, seed = 1, icon, layer } = {}) {
    const c = this.ctx, s = this.w(id, x, y, w, h, { off, primary, snd, layer }), cx = x + w / 2, cy = y + h / 2, tone = off ? 'dull' : kind, light = kind !== 'paper';
    if (s.hov > .02) k.glow(c, cx, cy, w * .62, '#ffb04a', s.hov * .55);
    c.save(); c.translate(cx, cy - s.hov * 4 + s.prs * 7); c.rotate(-s.hov * .008); c.scale(1 + s.hov * .02 - s.prs * .035, 1 + s.hov * .02 - s.prs * .05); c.translate(-cx, -cy);
    k.paper(c, x, y, w, h, { tone, shape, seed });
    if (s.foc) { c.strokeStyle = k.C.gold; c.lineWidth = 4; c.lineJoin = 'round'; c.setLineDash([16, 9]); c.lineDashOffset = -this.now / 40; c.strokeRect(x - 9, y - 9, w + 18, h + 18); c.setLineDash([]); }
    const col = light ? k.C.cream : k.C.ink, tx = shape === 'tag' ? cx - h * .04 : cx; if (icon) icon(c, cx, cy, col);
    if (sub) { k.text(c, label, tx, cy - 20, { size: Math.min(size, 50), col, align: 'center', max: w - 30 }); k.text(c, sub, tx, cy + 31, { size: 30, w: 400, col, align: 'center', max: w - 24 }); }
    else if (label) k.text(c, label, tx, cy, { size, col, align: 'center', max: w - (shape === 'tag' ? 50 : 20) });
    c.restore(); return s.click;
  }
  slider(id, x, y, w, v, set) {
    const c = this.ctx, s = this.w(id, x - 30, y - 46, w + 60, 92, { slider: true }), S = this.slide?.id === id ? this.slide : null;
    if (S) { const n = k.clamp(S.step ? Math.round(v * 10 + S.step) / 10 : (S.x - x) / w); if (n !== v) { set(v = n); this.slide = null; if (S.step) this.app.snd('ui'); } }
    c.save(); c.lineCap = 'round'; c.strokeStyle = 'rgba(70,45,20,.35)'; c.lineWidth = 12; c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.stroke(); c.strokeStyle = k.C.red; c.lineWidth = 8; c.beginPath(); c.moveTo(x, y); c.lineTo(x + w * v, y); c.stroke(); c.restore();
    k.glow(c, x + w * v, y, 60 + s.hov * 20, '#ff9a3c', .5 * v + .1); k.lampIcon(c, x + w * v, y + 2, 66 + (s.hov > .5 ? 6 : 0), v > 0); if (s.foc) { c.strokeStyle = k.C.red; c.lineWidth = 3; c.setLineDash([12, 8]); c.strokeRect(x - 34, y - 44, w + 68, 88); c.setLineDash([]); }
  }
}
