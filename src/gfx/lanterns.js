// ACTOR: loading + shared drawing helpers + the four paper lanterns.
import { makeCanvas, loadImg, loadBin } from '../platform.js';
export const CHAR_COL = { koi: '#ff6a3d', crane: '#bfe9ff', fox: '#ffc247', dragon: '#6fe0a0' };
const TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos, max = Math.max, min = Math.min, abs = Math.abs;
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k;

// ---------- splines / brush ----------
const pc = new Map();
export function pts(s) { let r = pc.get(s); if (!r) { r = s.trim().split(/\s+/).map(q => { const c = q.endsWith('!'), a = q.replace('!', '').split(','); return [+a[0], +a[1], c]; }); pc.set(s, r); } return r; }
export function sp(ctx, p, closed = true) { // Catmull-Rom through points; 3rd item = sharp corner
  if (typeof p === 'string') p = pts(p);
  const n = p.length, g = i => closed ? p[(i + n) % n] : p[max(0, min(n - 1, i))];
  ctx.moveTo(p[0][0], p[0][1]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2), e = b[2], f = c[2];
    ctx.bezierCurveTo(e ? b[0] + (c[0] - b[0]) / 3 : b[0] + (c[0] - a[0]) / 6, e ? b[1] + (c[1] - b[1]) / 3 : b[1] + (c[1] - a[1]) / 6,
      f ? c[0] - (c[0] - b[0]) / 3 : c[0] - (d[0] - b[0]) / 6, f ? c[1] - (c[1] - b[1]) / 3 : c[1] - (d[1] - b[1]) / 6, c[0], c[1]);
  }
  if (closed) ctx.closePath();
}
export function shape(ctx, p, fill, stroke, lw = 1) { ctx.beginPath(); sp(ctx, p); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); } }
export function line(ctx, p, col, lw = 1) { ctx.beginPath(); sp(ctx, p, false); ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.stroke(); }
export function sample(p, n) { // even-parameter samples of the open spline
  if (typeof p === 'string') p = pts(p); const o = [], m = p.length - 1, g = i => p[max(0, min(m, i))];
  for (let k = 0; k <= n; k++) { const u = k / n * m, i = min(m - 1, u | 0), t = u - i, a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2), t2 = t * t, t3 = t2 * t;
    o.push([.5 * (2 * b[0] + (c[0] - a[0]) * t + (2 * a[0] - 5 * b[0] + 4 * c[0] - d[0]) * t2 + (3 * b[0] - a[0] - 3 * c[0] + d[0]) * t3), .5 * (2 * b[1] + (c[1] - a[1]) * t + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * t2 + (3 * b[1] - a[1] - 3 * c[1] + d[1]) * t3)]); }
  return o;
}
export function taper(ctx, p, w, col, wf = t => sin(Math.PI * min(1, t * .9 + .1)) ** .8, n = 14) { // brush stroke with varying width
  const s = sample(p, n), L = [], R = [];
  for (let i = 0; i <= n; i++) { const a = s[max(0, i - 1)], b = s[min(n, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, h = w * wf(i / n) / 2; L.push([s[i][0] - dy / l * h, s[i][1] + dx / l * h]); R.push([s[i][0] + dy / l * h, s[i][1] - dx / l * h]); }
  ctx.beginPath(); ctx.moveTo(L[0][0], L[0][1]); for (const q of L) ctx.lineTo(q[0], q[1]); for (let i = n; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]); ctx.closePath(); if (col) { ctx.fillStyle = col; ctx.fill(); }
}
export const tail = t => 1 - t, root = t => (1 - t) ** .7;

// ---------- sprites ----------
export const SPR = {}; let ready = null, dots = {};
export const actorMasks = {};
export function loadActors() {
  return ready || (ready = (async () => {
    const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(await loadBin('actors/actors.json'))));
    await Promise.all(Object.entries(meta.sheets).map(async ([f, list]) => { const src = await loadImg('actors/' + f + '.webp'), im = makeCanvas(src.width, src.height); im.getContext('2d').drawImage(src, 0, 0); // premultiplied copy: cheaper to draw from
      for (const n in list) { const [sx, sy, sw, sh, ox, oy, k] = list[n]; SPR[n] = { im, sx, sy, sw, sh, ox, oy, k, w: sw / k, h: sh / k }; } }));
    Object.assign(actorMasks, meta.masks || {});
  })());
}
export function spr(ctx, n, x = 0, y = 0, s = 1) { const q = SPR[n]; if (q) ctx.drawImage(q.im, q.sx, q.sy, q.sw, q.sh, x - q.ox / q.k * s, y - q.oy / q.k * s, q.w * s, q.h * s); }
export function dot(col) { // cached soft glow, 128px
  let c = dots[col]; if (c) return c; c = dots[col] = makeCanvas(128, 128); const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  x.fillStyle = col; x.fillRect(0, 0, 128, 128); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(.25, 'rgba(0,0,0,.55)'); g.addColorStop(.55, 'rgba(0,0,0,.16)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.globalCompositeOperation = 'destination-in'; x.fillStyle = g; x.fillRect(0, 0, 128, 128); return c;
}
export function glow(ctx, x, y, r, col, a = 1, add = true) { if (a <= .004) return; const o = ctx.globalAlpha, g = ctx.globalCompositeOperation; ctx.globalAlpha = o * min(1, a); if (add) ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(dot(col), x - r, y - r, r * 2, r * 2); ctx.globalAlpha = o; ctx.globalCompositeOperation = g; }
// Bend a sprite along a chain P (flat x,y…). Sprite's right edge = P[0]. chord: optional fixed y-axis vector.
export function strip(ctx, n, P, segs, hs = 1, chord = null) {
  const q = SPR[n]; if (!q) return; const N = P.length / 2 - 1, M = ctx.getTransform(), dw = q.sw / segs, y0 = -q.oy / q.k, H = q.h;
  for (let i = 0; i < segs; i++) {
    const a = i / segs * N, b = (i + 1) / segs * N, ia = min(N - 1, a | 0), ib = min(N - 1, b | 0), fa = a - ia, fb = b - ib;
    const x1 = mix(P[ia * 2], P[ia * 2 + 2], fa), y1 = mix(P[ia * 2 + 1], P[ia * 2 + 3], fa), x2 = mix(P[ib * 2], P[ib * 2 + 2], fb), y2 = mix(P[ib * 2 + 1], P[ib * 2 + 3], fb);
    let ux = x1 - x2, uy = y1 - y2; const l = Math.hypot(ux, uy) || 1e-3; let vx, vy; if (chord) { vx = chord[0]; vy = chord[1]; } else { vx = -uy / l * hs; vy = ux / l * hs; }
    ctx.setTransform(M.a * ux + M.c * uy, M.b * ux + M.d * uy, M.a * vx + M.c * vy, M.b * vx + M.d * vy, M.a * x2 + M.c * y2 + M.e, M.b * x2 + M.d * y2 + M.f);
const ja = min(N - 1, ib + 1), jz = max(0, ia - 1), t1 = Math.atan2(P[jz * 2 + 1] - P[jz * 2 + 3], P[jz * 2] - P[jz * 2 + 2]), t2 = Math.atan2(P[ja * 2 + 1] - P[ja * 2 + 3], P[ja * 2] - P[ja * 2 + 2]); let dt = abs(t2 - t1); if (dt > Math.PI) dt = TAU - dt;
    const ov = 1 + min(dw * .8, dt * .25 * H * .5 / l * dw), L0 = q.sx + q.sw - (i + 1) * dw, X0 = max(q.sx, L0 - ov), X1 = min(q.sx + q.sw, L0 + dw + (i ? ov : 0)); ctx.drawImage(q.im, X0, q.sy, X1 - X0, q.sh, (X0 - L0) / dw, y0, (X1 - X0) / dw, H);
  }
  ctx.setTransform(M);
}
export function chain(o, x, y, ang, len, n) { // ang(i) absolute heading of the backward direction measured from -x
  o[0] = x; o[1] = y; const l = len / n; for (let i = 0; i < n; i++) { const a = ang(i / n, i); x -= cos(a) * l; y -= sin(a) * l; o[i * 2 + 2] = x; o[i * 2 + 3] = y; } o.length = n * 2 + 2; return o;
}
const FL = { koi: [2, -1], crane: [2, 0], fox: [2, -1], dragon: [30, 0] };
function flame(ctx, x, y, s, t, a) { // little visible flame behind the paper
  const f = 1 + .12 * sin(t * 11.3) + .08 * sin(t * 23.1), w = sin(t * 7.7) * 1.4 * s; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= a;
  glow(ctx, x, y, 30 * s * f, '#ff9a3c', .55); glow(ctx, x, y - 1 * s, 13 * s, '#ffe2a0', .9);
  ctx.beginPath(); ctx.moveTo(x + w, y - 12 * s * f); ctx.bezierCurveTo(x + 5 * s, y - 3 * s, x + 4.4 * s, y + 5 * s, x, y + 5 * s); ctx.bezierCurveTo(x - 4.4 * s, y + 5 * s, x - 4.6 * s, y - 2 * s, x + w, y - 12 * s * f); ctx.fillStyle = 'rgba(255,240,190,.85)'; ctx.fill(); ctx.restore();
}

// ---------- rigs ----------
const N = 14;
export function createRig(char) {
  const A = new Float32Array(N), P = [[], [], [], [], [], [], [], [], []];
  let turn = 1, face = 1, spd = 0, pit = 0, ph = char.length * 1.7, flap = 0, t = 0, lift = 0, init = false, dv = 0, ovy = 0;
  const rig = {
    char, x: 0, y: 0, vx: 0, vy: 0,
    update(dt, s) {
      dt = min(dt, .05); t += dt; if (!init) { init = true; turn = s.face || 1; }
      rig.x = s.x; rig.y = s.y; const vx = s.vx || 0, vy = s.vy || 0; face = s.face || face;
      turn += (face - turn) * (1 - Math.exp(-dt * 11)); const fv = Math.hypot(vx, vy); spd += (min(1.4, fv / 330) - spd) * (1 - Math.exp(-dt * 5));
      const want = clamp(Math.atan2(vy, abs(vx) + 190) * .85, -.8, .8); pit += (want - pit) * (1 - Math.exp(-dt * 9));
      dv += ((vy - ovy) - dv) * .2; ovy = vy;
      A[0] = pit; for (let i = 1; i < N; i++) A[i] += (A[i - 1] - A[i]) * (1 - Math.exp(-dt * (17 - i * .5)));
      ph += dt * (3.2 + spd * 5.2); flap += dt * (3.4 + spd * 3 + clamp(-vy / 200, 0, 1) * 5); lift += (clamp(vy / 300, -1, 1) - lift) * (1 - Math.exp(-dt * 6));
    },
    draw(ctx, o) {
      const lit = o.lit == null ? 1 : o.lit, T = o.time == null ? t : o.time, down = o.down, hurt = o.hurt || 0, dash = o.dash || 0;
      ctx.save(); ctx.translate(rig.x, rig.y);
      if (down) { ctx.translate(sin(T * 1.1 + ph) * 5, sin(T * 1.7) * 4); }
      const tw = abs(turn) < .16 ? .16 * (turn < 0 ? -1 : 1) : turn; ctx.scale(tw, 1);
      if (down) { ctx.rotate(.42 + sin(T * 1.1) * .16); ctx.scale(.86, .8); }
      if (dash) { ctx.save(); ctx.rotate(pit); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 9; i++) { const y = (i - 4) * 7, l = (120 + (i * 53 % 7) * 22) * dash; ctx.globalAlpha = .5 * dash * (1 - abs(i - 4) / 6); ctx.drawImage(dot(i % 3 ? CHAR_COL[char] : '#fff2c8'), -l - 20, y - 2.5, l + 40, 5); } ctx.restore(); ctx.rotate(pit * .6); ctx.scale(1 + .3 * dash, 1 - .2 * dash); ctx.rotate(-pit * .6); }
      const L = down ? 0 : clamp(lit), pass = (sfx, a) => { ctx.globalAlpha = a; BODY[char](ctx, sfx, { P, A, spd: down ? 0 : spd, pit: down ? 0 : pit, ph, flap, T, lift, down }); ctx.globalAlpha = 1; };
      if (L < .98) pass('_c', 1); if (L > .02) pass('', L >= .98 ? 1 : .15 + .85 * L);
      const f = FL[char], fx = f[0] * cos(pit), fy = char == 'dragon' ? P[0][5] : f[1] + f[0] * sin(pit); if (L > .02) flame(ctx, fx, fy, .8, T + ph, .35 + .65 * L);
      if (hurt) { ctx.globalCompositeOperation = 'lighter'; pass('', hurt * .8); glow(ctx, 0, 0, 80, '#ff3a20', hurt * .7); ctx.globalCompositeOperation = 'source-over';
        ctx.save(); ctx.translate(-6, -8); ctx.scale(.8, .8); ctx.rotate(-.5 - hurt * .9 + sin(T * 31) * .25); shape(ctx, '0,0! 5,-9! 9,-7! 13,-17! 20,-12! 17,-3! 9,1!', '#ffe6bd', '#8c2a16', .8); ctx.restore(); shape(ctx, '-12,-9! -2,-6! 5,-10! 8,-5! 1,-3! -5,-4!', 'rgba(90,20,8,.8)'); }
      if (down) for (let i = 0; i < 5; i++) { const u = (T * .3 + i / 5) % 1; glow(ctx, 4 + sin(T * 1.6 + i * 2 - u * 5) * (3 + u * 12), -8 - u * 62, 5 + u * 13, '#8e98b0', .4 * (1 - u) * min(1, u * 6), false); }
      ctx.restore();
    },
  };
  return rig;
}
const BODY = {
  koi(ctx, s, r) {
    const { P, A, spd, ph, T, down } = r, w = down ? .1 : .13 + spd * .13, d = down ? .35 : .12 * (1 - min(1, spd));
    const hx = 50 * cos(r.pit), hy = 50 * sin(r.pit), ang = (u, i) => r.pit * (1 - u) + A[min(N - 1, 1 + i * .5 | 0)] * u + sin(ph - u * 3.4) * w * (.25 + u * 1.7) - d * u;
    chain(P[0], hx, hy, ang, 102, 10); const n = P[0].length, ex = P[0][n - 2], ey = P[0][n - 1], ea = ang(1, 9);
    for (const [k, off] of [[1, .42], [2, -.38]]) { chain(P[k], ex + 5, ey, (u, i) => ea * (1 - u) + A[min(N - 1, 5 + i)] * u + off * (1 - u * .9) + sin(ph - 3.2 - u * 3.6 + k * .5) * (.22 + u * (.35 + spd * .2)) - (down ? .7 : .34 * (1 - min(1, spd))) * u, 98, 11); strip(ctx, 'koi_tail' + s, P[k], 9, k == 2 ? -1 : 1); }
    const fin = (x, y, a, sc) => { ctx.save(); ctx.translate(x, y); ctx.rotate(a); spr(ctx, 'koi_fin' + s, 0, 0, sc); ctx.restore(); };
    const m = (u) => { const i = min(8, u * 10 | 0); return [P[0][i * 2], P[0][i * 2 + 1]]; }; const q = m(.62);
    fin(q[0], q[1] + 8, r.pit - .15 + sin(ph * .7 + 1) * .2, .62); strip(ctx, 'koi_body' + s, P[0], 12); const p2 = m(.34); fin(p2[0], p2[1] + 7, r.pit - .12 + sin(ph * .7) * .38 - r.lift * .4, 1);
    for (let k = 0; k < 2; k++) line(ctx, [[hx - 5, hy + 7], [hx + 3 - k * 5, hy + 14], [hx - 6 - k * 5 - spd * 9, hy + 19 + sin(T * 3 + k) * 3]], s ? '#4a5060' : '#ffd89a', 1.3);
  },
  crane(ctx, s, r) {
    const { P, A, spd, ph, T, down } = r, fp = r.flap, glide = .5 + .5 * sin(fp * .23), am = down ? .12 : mix(.95, .45, glide * spd), beat = sin(fp) * am;
    ctx.save(); ctx.translate(0, down ? 0 : -cos(fp) * am * 4); ctx.rotate(r.pit * .5);
    for (let k = 0; k < 2; k++) { chain(P[k], -26, 4 + k * 3, (u, i) => A[min(N - 1, 3 + i)] * .8 - .08 - (down ? .7 : .22 * (1 - min(1, spd))) * (1 + u) + sin(ph * .5 - u * 2 + k) * .07, 62, 6); const q = P[k]; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(q[0], q[1]); for (let i = 1; i < 7; i++) ctx.lineTo(q[i * 2], q[i * 2 + 1]); ctx.strokeStyle = s ? '#2a3040' : k ? '#c8503c' : '#8c3a36'; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1; const e = [q[12], q[13]]; ctx.beginPath(); ctx.moveTo(e[0], e[1]); ctx.lineTo(e[0] - 9, e[1] + 3); ctx.moveTo(e[0], e[1]); ctx.lineTo(e[0] - 10, e[1] - 1); ctx.stroke(); }
    const wing = (k, far) => { // span chain goes from the shoulder outwards
      const b = down ? .55 : beat + .34 - r.lift * .25, x0 = far ? 13 : 7, y0 = -5; const c = P[k]; c[0] = x0; c[1] = y0; let x = x0, y = y0; const n = 8;
      for (let i = 0; i < n; i++) { const u = i / n, a = down ? -1.0 - u * 1.1 : (b * 1.25 - cos(fp) * am * u * .95 + (far ? .18 : 0) - .12 * u), l = 98 / n * (far ? .92 : 1); x += (-.36 - .42 * u - spd * .12 + (far ? .3 : 0)) * l; y -= sin(clamp(a, -1.45, 1.45)) * l * 1.02; c[i * 2 + 2] = x; c[i * 2 + 3] = y; } c.length = n * 2 + 2;
      const op = clamp(.62 + .5 * cos(fp + .6) * am, .25, 1); strip(ctx, 'crane_wing' + s, c, 9, 1, [-.62 - .2 * op, .34 + op * .32]); };
    ctx.save(); if (!s) ctx.globalAlpha *= .82; wing(2, true); ctx.restore(); spr(ctx, 'crane_body' + s);
    const nk = down ? 1 : 0, hx = 66 - spd * -4 - nk * 34, hy = -20 + r.pit * 14 + sin(ph * .5) * 2 + (1 - min(1, spd)) * -8 + nk * 44, c = P[4]; const sm = sample([[hx, hy], [hx - 9, hy + 3], [40, 1 + (hy + 20) * .3], [30, 2], [20, -1]], 10); for (let i = 0; i < 11; i++) { c[i * 2] = sm[i][0]; c[i * 2 + 1] = sm[i][1]; } c.length = 22; strip(ctx, 'crane_neck' + s, c, 9);
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(-r.pit * .15 + (down ? .9 : .05 + sin(T * .9) * .06)); spr(ctx, 'crane_head' + s); ctx.restore(); wing(3, false); ctx.restore();
  },
  fox(ctx, s, r) {
    const { P, A, spd, ph, T, down } = r, c = ph * .92, g = down ? -.9 : sin(c), rk = down ? 0 : cos(c); // g 1 = stretched, -1 = gathered
    ctx.save(); ctx.translate(0, down ? 0 : -cos(c - .6) * 4); ctx.rotate(r.pit * .75 + rk * .07);
    const st = 1 + g * .07, hipx = -27 * st, hipy = 1 + (1 - g) * 2.2, shx = 23 * st, shy = 2 + (1 - g) * 1.4;
    chain(P[0], hipx - 4, hipy - 5, (u, i) => A[min(N - 1, 2 + i)] * .9 - r.pit * .75 + (down ? -.9 : .30 - .42 * (1 - min(1, spd))) * (1 - u * 1.2) + sin(ph * .8 - u * 3) * (.16 + .26 * u) - rk * .12, 104, 12); strip(ctx, 'fox_tail' + s, P[0], 12);
    const leg = (k, n, x, y, a, b, len) => { const q = P[k], h = len / 6; let X = x, Y = y; q[0] = X; q[1] = Y; for (let i = 0; i < 6; i++) { const an = i < 2 ? a : i < 4 ? mix(a, b, i == 2 ? .5 : 1) : b + (n == 'fox_hind' ? .25 : -.1) * (i == 5 ? 1 : .5); X += sin(an) * h; Y += cos(an) * h; q[i * 2 + 2] = X; q[i * 2 + 3] = Y; } q.length = 14; strip(ctx, n + s, q, 6, -1); };
    const G = ph0 => down ? -.9 : sin(c + ph0); // angles: 0 = straight down, + = forward
    const F = p0 => { const v = G(p0), l = down ? 0 : max(0, cos(c + p0)); return [.12 + v * 1.12, -.28 + v * 1.5 - l * .9]; }, H = p0 => { const v = G(p0), l = down ? 0 : max(0, -cos(c + p0)); return [.18 - v * 1.05, -.52 - v * .85 - l * .5]; };
    ctx.save(); if (!s) ctx.globalAlpha *= .75; let q = F(-.5); leg(1, 'fox_fore', shx + 4, shy + 2, q[0], q[1], 47); q = H(-.45); leg(2, 'fox_hind', hipx + 5, hipy - 1, q[0], q[1], 54); ctx.restore();
    const m = sample([[36 * st, shy - 4], [18, -2 + g * 1.5], [0, -4 - (1 - g) * 2.4], [-18, -2], [-37 * st, hipy]], 10), Q = P[3]; for (let i = 0; i < 11; i++) { Q[i * 2] = m[i][0]; Q[i * 2 + 1] = m[i][1]; } Q.length = 22;
    q = H(0); strip(ctx, 'fox_body' + s, Q, 8); leg(4, 'fox_hind', hipx + 2, hipy - 3, q[0], q[1], 54); q = F(0); leg(5, 'fox_fore', shx, shy + 2, q[0], q[1], 47);
    ctx.translate(32 * st, shy - 8); ctx.rotate(-r.pit * .3 - rk * .08 + (down ? .8 : -.05)); spr(ctx, 'fox_head' + s); ctx.restore();
  },
  dragon(ctx, s, r) {
    const { P, A, spd, ph, T, down } = r, amp = down ? .5 : .52 + spd * .1; const hx = 56, hy = sin(ph * .8) * 5 + r.pit * 10;
    const ang = (u, i) => A[min(N - 1, i * .7 | 0)] * (.9 - u * .2) + sin(ph * .8 - u * 7.2 + .9) * amp * min(1, .35 + u * 2.2) * (1 - u * .25) - (down ? .5 * u : .1);
    chain(P[0], hx, hy, ang, 196, 20); const p = P[0], at = i => [p[i * 2], p[i * 2 + 1], Math.atan2(p[i * 2 - 1] - p[i * 2 + 1], p[i * 2 - 2] - p[i * 2])];
    const leg = (i, ph1, far) => { const q = at(i); ctx.save(); if (far && !s) ctx.globalAlpha *= .7; ctx.translate(q[0] + (far ? 5 : 0), q[1]); ctx.rotate(q[2] + .1 + sin(ph * .8 + ph1) * .35); spr(ctx, 'dragon_leg' + s); ctx.restore(); };
    leg(6, 2, 1); leg(13, 3.4, 1);
    const e = at(20); ctx.save(); ctx.translate(e[0] + 4, e[1]); ctx.rotate(e[2] + sin(ph - 7) * .25); spr(ctx, 'dragon_tuft' + s); ctx.restore();
    strip(ctx, 'dragon_body' + s, p, 25); leg(5, 0); leg(12, 1.6);
    const ha = r.pit * .7 + sin(ph * .8 + .5) * .08 + (down ? .7 : -.06); ctx.save(); ctx.translate(hx - 2, hy); ctx.rotate(ha); spr(ctx, 'dragon_head' + s);
    for (let k = 0; k < 2; k++) taper(ctx, [[37, 2], [44 - k * 4, 12 + k * 2], [26 - spd * 16, 19 + k * 7 + sin(T * 2.6 + k) * 4], [2 - spd * 24, 15 + k * 9 + sin(T * 2.6 + k - 1) * 8 - A[5] * 14]], 2.1, s ? '#525a66' : '#ffe9a8', root, 12); ctx.restore();
  },
};
