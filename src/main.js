// Browser shell: canvas, quality, clock (also in a hidden tab), input, name box, invite.
import * as sim from './sim/index.js';
import * as scene from './gfx/scene.js';
import * as fx from './gfx/fx.js';
import * as frame from './gfx/frame.js';
import * as lanterns from './gfx/lanterns.js';
import * as enemies from './gfx/enemies.js';
import * as boss from './gfx/boss.js';
import * as portraits from './gfx/portraits.js';
import * as icons from './gfx/icons.js';
import * as audio from './audio/audio.js';
import { App } from './flow.js';
import { makeMods, loadAll } from './ui/mods.js';
import { peerTransport } from './net/transport.js';
import { drawRotate } from './ui/screens.js';
import { setScale } from './ui/kit.js';

const cv = document.getElementById('c'), ctx = cv.getContext('2d', { alpha: false }), Q = new URLSearchParams(location.search), coarse = matchMedia('(pointer: coarse)').matches;
const store = k => k === 'qg.tok' ? sessionStorage : localStorage, storage = { getItem: k => { try { return store(k).getItem(k); } catch { return null; } }, setItem: (k, v) => { try { store(k).setItem(k, v); } catch { } } };
let V = { x: 0, y: 0, w: 1600, h: 900 }, ins = { l: 0, r: 0, t: 0, b: 0 }, S = 1, css = 1, box = { x: 0, y: 0 }, portrait = false, level = coarse ? 1 : 0, dirty = true;
const mods = makeMods({ sim, scene, fx, frame, lanterns, enemies, boss, portraits, icons, audio });
const app = globalThis.__app = new App({
  mods, storage, now: performance.now(), transport: peerTransport({ ph: Q.get('ph') }), hidden: () => document.hidden, primary: () => !document.hidden, log: e => { if (Q.has('debug')) console.error(e); },
  vibrate: ms => { try { app.set.shake && navigator.vibrate?.(ms); } catch { } }, onQuality: () => { slow = 0; if (app.set.q === 'auto') level = coarse ? 1 : 0; dirty = true; },
  fullscreen: document.documentElement.requestFullscreen ? () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape').catch(() => { })).catch(() => { }); } : null,
  promptName, copyInvite,
});
const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.append(probe);
function layout() {
  dirty = false; const W = innerWidth, H = innerHeight, dpr = devicePixelRatio || 1; portrait = coarse && H > W * 1.05;
  if (portrait) { const k = Math.min(dpr, 1080 / W); cv.width = W * k; cv.height = H * k; cv.style.cssText = `left:0;top:0;width:${W}px;height:${H}px`; setScale(1); return; }
  const w = Math.max(1600, Math.min(2100, 900 * W / H)); css = Math.min(W / w, H / 900); V = { x: (1600 - w) / 2, y: 0, w, h: 900 }; const cw = w * css, ch = 900 * css; box = { x: (W - cw) / 2, y: (H - ch) / 2 };
  const q = app.set.q === 'auto' ? [1080, 810, 600][level] : { high: 1080, mid: 810, low: 600 }[app.set.q] || 810, bh = Math.max(480, Math.min(q, ch * dpr)); S = bh / 900; cv.width = Math.round(w * S); cv.height = Math.round(bh); cv.style.cssText = `left:${box.x}px;top:${box.y}px;width:${cw}px;height:${ch}px`; setScale(S); try { frame.setQuality?.(app.set.q === 'auto' ? ['high', 'mid', 'low'][level] : app.set.q); } catch { }
  const p = getComputedStyle(probe), g = (v, o) => Math.max(0, (parseFloat(v) || 0) - o) / css; ins = { l: g(p.paddingLeft, box.x), r: g(p.paddingRight, box.x), t: g(p.paddingTop, box.y), b: g(p.paddingBottom, box.y) };
}
addEventListener('resize', () => dirty = true); addEventListener('orientationchange', () => setTimeout(() => dirty = true, 250));

// ---------- clock
let last = 0, avg = 16, slow = 0;
function loop(now) {
  requestAnimationFrame(loop); if (dirty) layout(); const d = now - last; last = now;
  if (d < 200) { avg += (d - avg) * .05; if (app.set.q === 'auto' && level < 2 && app.local !== 'loading') { slow = avg > 21 ? slow + d : Math.max(0, slow - d * 2); if (slow > 2500) { level++; slow = 0; avg = 16; dirty = true; } } }
  if (coarse || gpSeen) app.input.gamepad(gpSeen ? [...navigator.getGamepads()].find(Boolean) : null);
  app.tick(performance.now()); ctx.setTransform(1, 0, 0, 1, 0, 0); if (portrait) return drawRotate(ctx, cv.width, cv.height, now / 1000);
  ctx.setTransform(S, 0, 0, S, -V.x * S, 0); app.draw(ctx, V, ins);
}
let gpSeen = false; addEventListener('gamepadconnected', () => gpSeen = true);
const bg = () => { if (document.hidden) app.tick(performance.now()); };
try { const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),25)'], { type: 'text/javascript' }))); w.onmessage = bg; w.onerror = () => setInterval(bg, 250); } catch { setInterval(bg, 250); }
document.addEventListener('visibilitychange', () => { app.input.reset(); mods.audio.setVol?.(document.hidden ? { music: 0, sfx: 0 } : { music: app.set.music, sfx: app.set.sfx }); });
addEventListener('pagehide', () => { try { app.role === 'host' ? app.net.cast({ t: 'bye' }) : app.cli?.send({ t: 'bye' }); } catch { } });

// ---------- input
const pt = e => [(e.clientX - box.x) / css + V.x, (e.clientY - box.y) / css], kind = e => e.pointerType === 'mouse' ? 'mouse' : 'touch';
let dlg = null; const unlock = () => { try { mods.audio.unlock(); } catch { } };
addEventListener('pointerdown', e => { unlock(); if (dlg || portrait) return; e.preventDefault(); app.input.pointer('down', e.pointerId, ...pt(e), kind(e), e.button); }, { passive: false });
addEventListener('pointermove', e => { if (!dlg) app.input.pointer('move', e.pointerId, ...pt(e), kind(e)); });
for (const [n, k] of [['pointerup', 'up'], ['pointercancel', 'cancel']]) addEventListener(n, e => { unlock(); if (!dlg) app.input.pointer(k, e.pointerId, ...pt(e), kind(e), e.button); });
for (const n of ['contextmenu', 'touchstart', 'touchmove', 'gesturestart', 'dblclick']) addEventListener(n, e => { if (!dlg) e.preventDefault(); }, { passive: false });
addEventListener('keydown', e => { unlock(); if (dlg || e.ctrlKey || e.metaKey || e.altKey) return; if (/^(Arrow|Space|Tab|Backspace|Enter)/.test(e.code)) e.preventDefault(); app.input.key(e.code === 'NumpadEnter' ? 'Enter' : e.code, true, e.repeat); });
addEventListener('keyup', e => app.input.key(e.code, false)); addEventListener('blur', () => app.input.reset());

function promptName(cur, cb) {
  if (dlg) return; dlg = document.createElement('form'); dlg.className = 'nm'; dlg.innerHTML = '<div><label for="n">今晚怎麼稱呼你？</label><input id="n" maxlength="12" autocomplete="off" enterkeyhint="done"><p>最多六個字</p><span><button type="button">取消</button><button>就叫這個</button></span></div>';
  document.body.append(dlg); const i = dlg.querySelector('input'), end = v => { if (!dlg) return; dlg.remove(); dlg = null; app.input.reset(); if (v) cb(v); }; i.value = cur; i.focus(); i.select();
  dlg.onsubmit = e => { e.preventDefault(); end(i.value.trim()); }; dlg.querySelector('button').onclick = () => end(null); dlg.onkeydown = e => { if (e.key === 'Escape') end(null); };
}
async function copyInvite(code, cb) {
  const web = /^https?:$/.test(location.protocol), url = web ? `${location.origin}${location.pathname}?r=${code}` + (Q.get('ph') ? `&ph=${Q.get('ph')}` : '') : '', s = web ? `來跟我一起牽光！房號 ${code}\n${url}` : `來跟我一起牽光！打開遊戲，按「輸入房號」，輸入 ${code}`;
  if (coarse && navigator.share) { try { await navigator.share({ text: s }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(s); return cb(true); } catch { } const a = document.createElement('textarea'); a.value = s; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { } a.remove(); cb(ok);
}

mods.fx.raw?.setShake?.(app.set.shake); layout(); requestAnimationFrame(loop);
const fonts = document.fonts ? ['700 40px "LXGW WenKai TC"', '400 40px "LXGW WenKai TC"', '900 40px "Noto Serif TC"'].map(f => document.fonts.load(f, '牽光').catch(() => { })) : [];
loadAll(app, fonts).then(() => setTimeout(() => { const r = Q.get('r'); app.go('title'); if (/^\d{5}$/.test(r || '')) { app.go('join'); app.enter(r); } }, 450), e => { console.error(e); app.loadErr = true; });
