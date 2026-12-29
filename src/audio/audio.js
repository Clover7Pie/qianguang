// 《牽光》 audio: looped music (lazy decode, crossfade, ducking) + one sfx sprite. No-op without WebAudio (Node).
import { loadBin } from '../platform.js';
// Tables between the markers are written by tools/bake-audio.py (loop lengths in s; sprite [offset, duration]).
// <baked>
const MUSIC = {"title": 64.0, "s1": 71.111111, "s2": 72.0, "s3": 76.190476, "boss": 72.727279, "boss3": 53.333333, "ending": 90.0};
const SPR = {"hit0":[0.3,0.16],"hit1":[0.52,0.16],"hit2":[0.74,0.16],"kill0":[0.96,0.5],"kill1":[1.52,0.5],"spark0":[2.08,0.22],"spark1":[2.36,0.22],"block":[2.64,0.24],"hurt":[2.94,0.7],"down":[3.7,2.0],"relight":[5.76,1.8],"dash0":[7.62,0.4],"dash1":[8.08,0.4],"cross":[8.54,2.1],"lamp0":[10.7,1.4],"lamp1":[12.16,1.4],"lamp2":[13.62,1.4],"lamp3":[15.08,1.4],"lamp4":[16.54,1.4],"shard0":[18.0,0.32],"shard1":[18.38,0.32],"shard2":[18.76,0.32],"shard3":[19.14,0.32],"shard4":[19.52,0.32],"heal":[19.9,1.6],"cut":[21.56,0.34],"tele":[21.96,0.5],"roar":[22.52,2.6],"purr":[25.18,1.9],"paw0":[27.14,0.99998],"paw1":[28.19998,0.99998],"thunder":[29.25995,2.79998],"bossPhase":[32.11993,2.9],"talk":[35.07993,0.2],"segment":[35.33993,1.5],"ui":[36.89993,0.09],"ok":[37.04993,0.45],"back":[37.55993,0.34998],"join":[37.96991,1.2],"leave":[39.22991,1.1],"type0":[40.38991,0.05499],"type1":[40.5049,0.05499],"type2":[40.61989,0.05499],"count":[40.73488,0.25],"upgrade":[41.04488,1.79998],"stageClear":[42.90485,4.40345],"win":[47.3683,2.32857],"fail":[49.75687,3.3],"teamDown":[53.11687,3.8],"victory":[56.97687,7.19286],"rain":[64.34973,6.0]};
// </baked>
const LOOP0 = 0.12, KEEP = 3;
// Pitched effects follow the key of the current track (semitones; effects are recorded in D pentatonic).
const KEY = { title: 0, s1: 0, s2: -2, s3: 1, boss: -2, boss3: 3, ending: 0 };
const PITCHED = new Set(['lamp', 'shard', 'heal', 'relight', 'cross', 'join', 'leave', 'ok', 'back', 'segment', 'upgrade', 'talk', 'kill', 'stageClear', 'win']);
// id: [min gap s, max voices, random rate spread, duck amount, duck seconds]
const RULE = {
  hit: [.083, 4, .10], kill: [.05, 5, .08], spark: [.07, 3, .08], block: [.06, 3, .08], hurt: [.12, 3, .05], down: [.2, 2, .02], relight: [.2, 2, 0], dash: [.04, 4, .07],
  cross: [.12, 2, 0, .32, .7], lamp: [.05, 5, 0], shard: [.035, 6, 0], heal: [.3, 2, 0], cut: [.08, 3, .06], tele: [.12, 3, .04], roar: [.6, 1, .05, .35, 1.4], purr: [1.5, 1, .04],
  paw: [.1, 2, .06, .15, .3], thunder: [.4, 2, .1], bossPhase: [1, 1, 0, .5, 2], talk: [.08, 2, .08], segment: [.5, 1, 0], stageClear: [2, 1, 0, .65, 3.6], teamDown: [2, 1, 0, .6, 3],
  victory: [3, 1, 0, .75, 6], ui: [.03, 3, .05], ok: [.05, 2, 0], back: [.05, 2, 0], join: [.1, 3, 0], leave: [.1, 2, 0], type: [.045, 2, .12], count: [.1, 2, 0], fail: [1, 1, 0, .5, 2.6], win: [.5, 1, 0, .4, 1.6], upgrade: [.1, 3, 0],
};
const VAR = {}; // family -> variant names
for (const k in SPR) { const f = k.replace(/\d+$/, ''); (VAR[f] || (VAR[f] = [])).push(k); }
const CLIMB = { lamp: 1.6, shard: .9 }; // quick succession climbs the scale instead of picking at random
const ALIVE_MAX = 26;

let ctx = null, dead = false, master, musicBus, duckG, sfxBus, spr = null, sprShift = 0, sprP = null;
const vol = { music: .8, sfx: .9 };
const raw = {}, bufs = new Map(), last = {}, live = {}, climb = {}, loops = {};
let alive = 0, want = null, cur = null, token = 0, wantFade = 1.2, hooked = false;

function make() {
  if (ctx || dead) return ctx;
  try {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) { dead = true; return null; }
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch { ctx = new AC(); }
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = .004; comp.release.value = .18;
    master = ctx.createGain(); master.gain.value = .31; // cancels the compressor's make-up gain (~+4.5 dB) and halves the level for the shaper below
    const clip = ctx.createWaveShaper(), cv = new Float32Array(2049); // transparent below 0.75, soft knee to 0.98, never clips
    for (let i = 0; i < 2049; i++) { const x = (i / 1024 - 1) * 2, a = Math.abs(x); cv[i] = Math.sign(x) * (a < .75 ? a : .75 + .23 * Math.tanh((a - .75) / .23)); }
    clip.curve = cv;
    musicBus = ctx.createGain(); duckG = ctx.createGain(); sfxBus = ctx.createGain();
    musicBus.gain.value = curve(vol.music); sfxBus.gain.value = curve(vol.sfx);
    musicBus.connect(duckG); duckG.connect(comp); sfxBus.connect(comp); comp.connect(master); master.connect(clip); clip.connect(ctx.destination);
    hook();
  } catch { ctx = null; dead = true; }
  return ctx;
}
const curve = v => { v = Math.max(0, Math.min(1, +v || 0)); return v * v * 1.15; };
function hook() {
  if (hooked || typeof document === 'undefined') return; hooked = true;
  const wake = () => { if (ctx && ctx.state !== 'running' && !document.hidden) { const p = ctx.resume(); p && p.catch && p.catch(() => {}); } };
  for (const e of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']) addEventListener(e, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (!ctx) return; try { if (document.hidden) { const p = ctx.suspend(); p && p.catch && p.catch(() => {}); } else wake(); } catch {} });
  addEventListener('pageshow', wake); addEventListener('focus', wake);
}
function decode(ab) { return new Promise((ok, no) => { try { const p = ctx.decodeAudioData(ab, ok, no); p && p.then && p.then(ok, no); } catch (e) { no(e); } }); }
const fetchRaw = id => raw[id] || (raw[id] = loadBin('audio/' + id + '.mp3').catch(e => { delete raw[id]; throw e; }));

async function loadSprite() {
  if (spr || !make()) return;
  if (!sprP) sprP = (async () => {
    const b = await decode((await fetchRaw('sfx')).slice(0)); delete raw.sfx;
    // A marker click sits at exactly 0.1 s: measures the decoder's own delay (some browsers keep the mp3 padding).
    const d = b.getChannelData(0), n = Math.min(d.length, Math.floor(b.sampleRate * .28)); let m = 0, at = 0;
    for (let i = 0; i < n; i++) { const a = Math.abs(d[i]); if (a > m) { m = a; at = i; } }
    sprShift = m > .1 ? at / b.sampleRate - .10002 : 0; if (Math.abs(sprShift) > .08) sprShift = 0;
    spr = b; for (const id in loops) if (loops[id].on) startLoop(id);
  })().catch(() => { sprP = null; });
  return sprP;
}
async function getTrack(id) {
  if (bufs.has(id)) { const b = bufs.get(id); bufs.delete(id); bufs.set(id, b); return b; }
  const p = (async () => decode((await fetchRaw(id)).slice(0)))(); bufs.set(id, p);
  p.catch(() => bufs.delete(id));
  for (const k of bufs.keys()) { if (bufs.size <= KEEP) break; if (k !== id && k !== want && !(cur && cur.id === k)) bufs.delete(k); }
  return p;
}
function stopCur(fade) {
  if (!cur) return; const c = cur, t = ctx.currentTime; cur = null;
  try { const g = c.g.gain; const v = g.value; g.cancelScheduledValues(t); g.setValueAtTime(v, t); g.setTargetAtTime(0, t, Math.max(.02, fade / 4)); c.src.stop(t + fade * 1.5 + .1); } catch {}
}
function duck(amount, secs) {
  const g = duckG.gain, t = ctx.currentTime, v = g.value, to = Math.min(v, 1 - amount);
  g.cancelScheduledValues(t); g.setValueAtTime(v, t); g.setTargetAtTime(to, t, .035); g.setTargetAtTime(1, t + secs * .55, Math.max(.12, secs * .28));
}
function startLoop(id) {
  const L = loops[id]; if (!spr || !L || L.src || !SPR[id]) return;
  try {
    const s = ctx.createBufferSource(), g = ctx.createGain(), [o, d] = SPR[id]; s.buffer = spr; s.loop = true; s.loopStart = o + sprShift; s.loopEnd = o + d + sprShift;
    g.gain.value = 0; g.gain.setTargetAtTime(L.vol, ctx.currentTime, .6); s.connect(g); g.connect(sfxBus); s.start(0, s.loopStart); L.src = s; L.g = g;
  } catch {}
}

export const audio = {
  /** Call inside the first user gesture (safe to call repeatedly). */
  unlock() {
    if (!make()) return;
    try {
      if (ctx.state !== 'running') { const p = ctx.resume(); p && p.catch && p.catch(() => {}); }
      const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0); // iOS
    } catch {}
    loadSprite();
  },
  /** Fetches effects and the title track; the other tracks follow quietly. Never rejects. */
  async load(onProg) {
    const p = v => { try { onProg && onProg(v); } catch {} };
    if (!(globalThis.AudioContext || globalThis.webkitAudioContext)) { p(1); return; }
    let n = 0; const ids = ['sfx', 'title'];
    await Promise.all(ids.map(id => fetchRaw(id).catch(() => {}).then(() => p(++n / ids.length))));
    (async () => { for (const id in MUSIC) await fetchRaw(id).catch(() => {}); })();
  },
  /** Crossfades to a track; null fades out. Same id again = keeps playing. */
  music(id, o) {
    const fade = o && o.fade != null ? +o.fade : 1.2;
    if (id && !MUSIC[id]) return;
    if (id === want && (cur || id)) return;
    want = id || null; wantFade = fade; const my = ++token;
    if (!make()) return;
    if (!want) { stopCur(fade); return; }
    getTrack(id).then(buf => {
      if (my !== token) return; stopCur(fade);
      const s = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime; s.buffer = buf; s.loop = true; s.loopStart = LOOP0; s.loopEnd = LOOP0 + MUSIC[id];
      g.gain.setValueAtTime(fade > .05 ? 0 : 1, t); if (fade > .05) g.gain.linearRampToValueAtTime(1, t + fade * .7);
      s.connect(g); g.connect(musicBus); s.start(t, .24); cur = { id, src: s, g };
      if (id === 'boss') setTimeout(() => { if (want === 'boss') audio.preload('boss3'); }, 4000); // phase 3 must switch at once
    }).catch(() => { if (my === token) want = null; });
  },
  /** Decode ahead of time so that music(id) starts at once. */
  preload(id) { if (MUSIC[id] && make()) getTrack(id).catch(() => {}); },
  /** opts: vol 0..1+, rate, pan −1..1 or x (logical 0..1600). */
  sfx(id, o) {
    const vs = VAR[id]; if (!vs || !make()) return;
    if (!spr) { loadSprite(); return; }
    if (ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime, r = RULE[id] || [.05, 3, 0], ago = now - (last[id] ?? -9);
      if (ago < r[0] || (live[id] || 0) >= r[1]) return;
      if (alive >= ALIVE_MAX && (id === 'hit' || id === 'spark' || id === 'block' || id === 'shard' || id === 'type')) return;
      last[id] = now;
      let v = o && o.vol != null ? +o.vol : 1, k;
      if (id === 'hit' || id === 'spark' || id === 'block') v *= .45 + .55 * Math.min(1, ago / .5); // repeats sit back
      if (CLIMB[id]) { const c = climb[id] = ago < CLIMB[id] ? (climb[id] || 0) + 1 : 0; const n = vs.length, z = c % (2 * n - 2); k = vs[z < n ? z : 2 * n - 2 - z]; }
      else k = vs.length > 1 ? vs[(Math.random() * vs.length) | 0] : vs[0];
      const [off, dur] = SPR[k], s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = spr;
      let rate = (o && o.rate) || 1; rate *= 1 + (Math.random() * 2 - 1) * (r[2] || 0) * .6;
      if (PITCHED.has(id) && cur) rate *= 2 ** ((KEY[cur.id] || 0) / 12);
      s.playbackRate.value = rate; g.gain.value = Math.max(0, v); s.connect(g);
      let pan = o ? (o.pan != null ? +o.pan : o.x != null ? (o.x / 1600) * 2 - 1 : 0) : 0; if (!(pan === pan)) pan = 0; pan = Math.max(-.75, Math.min(.75, pan * .75));
      if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(sfxBus); } else g.connect(sfxBus);
      live[id] = (live[id] || 0) + 1; alive++; s.onended = () => { live[id]--; alive--; try { g.disconnect(); } catch {} };
      s.start(now, Math.max(0, off + sprShift), dur);
      if (r[3]) duck(r[3], r[4]);
    } catch {}
  },
  /** Ambient loop ('rain'); on = false | true | 0..1 loudness. */
  loop(id, on) {
    if (!SPR[id]) return; const L = loops[id] || (loops[id] = { on: false, src: null, vol: 1 });
    const v = on === true ? 1 : Math.max(0, +on || 0); if (L.on === v > 0 && Math.abs(L.vol - v) < .02) return;
    L.on = v > 0; if (L.on) L.vol = v;
    if (!make()) return;
    if (L.on) { if (L.src) L.g.gain.setTargetAtTime(v, ctx.currentTime, .4); else if (spr) startLoop(id); else loadSprite(); }
    else if (L.src) { const { src, g } = L; L.src = null; try { g.gain.setTargetAtTime(0, ctx.currentTime, .5); src.stop(ctx.currentTime + 2.5); } catch {} }
  },
  setVol(o) {
    if (!o) return; if (o.music != null) vol.music = +o.music; if (o.sfx != null) vol.sfx = +o.sfx; if (!ctx) return;
    musicBus.gain.setTargetAtTime(curve(vol.music), ctx.currentTime, .05); sfxBus.gain.setTargetAtTime(curve(vol.sfx), ctx.currentTime, .05);
  },
  /** For debugging and tests. */
  info() { return { state: ctx ? ctx.state : dead ? 'none' : 'idle', music: cur && cur.id, want, decoded: [...bufs.keys()], alive, sprShift }; },
};
export default audio;
