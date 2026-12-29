// Keyboard, mouse, touch and gamepad to steering + UI events. All coordinates are logical.
const MOVE = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
const DASH = new Set(['Space', 'KeyJ', 'KeyK', 'ShiftLeft', 'ShiftRight', 'Enter']);
export class Input {
  constructor(app) { this.app = app; this.keys = new Set(); this.q = []; this.ptr = new Map(); this.mouse = { x: -1e4, y: 0, in: false }; this.touch = false; this.stick = null; this.hold = null; this.dash = false; this.dashAt = -1e9; this.anyHeld = null; this.pad = { mx: 0, my: 0 }; }
  get playing() { const a = this.app; return a.flow?.scr === 'play' && !a.overlay; }
  doDash() { this.dash = true; this.dashAt = this.app.now; }
  takeDash() { const d = this.dash && this.app.now - this.dashAt < 160; this.dash = false; return d; }
  key(code, down, rep) {
    if (!down) { this.keys.delete(code); if (this.anyHeld === code) this.anyHeld = null; return; }
    if (rep) { if (/^Arrow/.test(code)) this.q.push({ k: code }); return; }
    this.touch = false; this.keys.add(code); this.anyHeld = code; if (this.playing && DASH.has(code)) this.doDash(); this.q.push({ k: code });
  }
  pointer(type, id, x, y, kind = 'mouse', btn = 0) {
    if (kind === 'mouse') { this.mouse.x = x; this.mouse.y = y; this.mouse.in = true; } if (type === 'down') this.touch = kind !== 'mouse';
    if (type === 'move') { const p = this.ptr.get(id); if (p) { p.x = x; p.y = y; } if (this.stick?.id === id) this.drag(x, y); if (this.hold?.id === id) { this.hold.x = x; this.hold.y = y; } this.q.push({ p: 'move', id, x, y }); return; }
    if (type === 'down') {
      this.ptr.set(id, { x, y, t: this.app.now });
      if (this.playing && !this.app.ui.over(x, y)) {
        if (kind === 'mouse') btn === 2 ? this.doDash() : this.hold = { id, x, y }; else if (x < 760) this.stick = { id, bx: x, by: y, x, y }; else this.doDash();
        return;
      }
      this.q.push({ p: 'down', id, x, y, btn });
    } else { this.ptr.delete(id); if (this.stick?.id === id) this.stick = null; if (this.hold?.id === id) this.hold = null; this.q.push({ p: type, id, x, y }); }
  }
  drag(x, y) { const s = this.stick; s.x = x; s.y = y; const d = Math.hypot(x - s.bx, y - s.by); if (d > 105) { s.bx += (x - s.bx) * (1 - 105 / d); s.by += (y - s.by) * (1 - 105 / d); } }
  reset() { this.keys.clear(); this.ptr.clear(); this.stick = this.hold = null; this.anyHeld = null; }
  steer(me) {
    if (!this.playing) return { mx: 0, my: 0 }; let mx = 0, my = 0;
    for (const k of this.keys) { const m = MOVE[k]; if (m) { mx += m[0]; my += m[1]; } }
    mx = Math.sign(mx); my = Math.sign(my);
    if (this.stick) { const s = this.stick; mx = (s.x - s.bx) / 78; my = (s.y - s.by) / 78; if (Math.hypot(mx, my) < .14) mx = my = 0; }
    else if (this.hold && me) { const dx = this.hold.x - me.x, dy = this.hold.y - me.y, d = Math.hypot(dx, dy); if (d > 8) { const k = Math.min(1, d / 90) / d; mx = dx * k; my = dy * k; } }
    else if (this.pad.mx || this.pad.my) { mx = this.pad.mx; my = this.pad.my; }
    const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; } return { mx, my };
  }
  gamepad(gp) { // polled by main.js
    if (!gp) return; const d = v => Math.abs(v) < .2 ? 0 : v, b = i => !!gp.buttons[i]?.pressed; this.pad = { mx: d(gp.axes[0] || 0) + (b(15) ? 1 : 0) - (b(14) ? 1 : 0), my: d(gp.axes[1] || 0) + (b(13) ? 1 : 0) - (b(12) ? 1 : 0) };
    const now = { Enter: b(0), Escape: b(1) || b(9), ArrowLeft: this.pad.mx < -.6, ArrowRight: this.pad.mx > .6, ArrowUp: this.pad.my < -.6, ArrowDown: this.pad.my > .6 }, was = this.padWas || {};
    for (const k in now) if (now[k] && !was[k]) { if (this.playing) { if (k === 'Enter') this.doDash(); else if (k === 'Escape') this.q.push({ k }); } else this.q.push({ k }); } this.padWas = now;
  }
}
