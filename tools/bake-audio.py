#!/usr/bin/env python3
# 《牽光》 score + sound design, fully synthesized. usage: bake-audio.py music [ids..] | sfx | pack | report
# Every track is rendered on a CIRCULAR buffer (notes, reverb, delay, EQ, dynamics all wrap), so loops are seamless.
import sys, os, json, subprocess, re
import numpy as np
from scipy.signal import lfilter, butter
from scipy.ndimage import uniform_filter1d, maximum_filter1d, minimum_filter1d
from multiprocessing import Pool
SR = 44100; ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = ROOT + '/assets/audio'; TMP = '/tmp/qg-audio'; os.makedirs(TMP, exist_ok=True); os.makedirs(OUT, exist_ok=True)
f32 = np.float32
NN = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)
def N(s):
    m = re.match(r'([A-G])([#b]?)(-?\d)', s); return NN[m[1]] + {'#': 1, 'b': -1, '': 0}[m[2]] + 12 * (int(m[3]) + 1)
def mtof(m): return 440 * 2 ** ((m - 69) / 12)
def tt(n): return np.arange(n, dtype=np.float64) / SR
# ---------- DSP ----------
def horner(a, z):
    y = np.zeros_like(z)
    for c in a[::-1]: y += c; y *= z
    return y
def peq(x, f, q, db):
    A = 10 ** (db / 40); w = 2 * np.pi * f / SR; al = np.sin(w) / (2 * q); c = np.cos(w)
    b = np.array([1 + al * A, -2 * c, 1 - al * A]); a = np.array([1 + al / A, -2 * c, 1 - al / A]); return lfilter(b / a[0], a / a[0], x)
_bf = {}
def filt(x, kind, f, o=2):
    k = (kind, str(f), o)
    if k not in _bf: _bf[k] = butter(o, np.array(f) / (SR / 2), kind)
    return lfilter(*_bf[k], x)
def bodyg(f, peaks, floor=.3): return floor + sum(a * np.exp(-.5 * (np.log2(f / fc) / w) ** 2) for fc, w, a in peaks)
def swept(rng, fc, bw):  # noise band following the frequency curve fc(t)
    n = len(fc); w = max(2, int(SR / bw)); nz = uniform_filter1d(uniform_filter1d(rng.standard_normal(n) + 1j * rng.standard_normal(n), w), w) * np.sqrt(w)
    return (nz * np.exp(2j * np.pi * np.cumsum(fc) / SR)).real
# ---------- plucked strings, piano ----------
PL = {
 'guzheng': dict(p=.12, al=.82, fc=5400, t60=5.2, hd=.11, nz=.10, body=[(210, .6, 1), (520, .5, .7), (1500, .7, .5), (3200, .5, .35)], damp=0, K=36),
 'pipa':    dict(p=.09, al=.72, fc=5200, t60=1.5, hd=.13, nz=.22, body=[(420, .5, 1), (950, .4, .9), (2300, .6, .8)], damp=9, K=34),
 'pizz':    dict(p=.22, al=1.15, fc=2300, t60=.62, hd=.22, nz=.10, body=[(280, .6, 1), (700, .6, .6)], damp=0, K=16),
 'bass':    dict(p=.3, al=1.35, fc=900, t60=1.7, hd=.25, nz=.05, body=[(90, .9, 1), (220, .8, .6)], damp=8, K=10),
 'piano':   dict(p=.12, al=1.2, fc=2500, t60=4.2, hd=.14, nz=.04, body=[(260, 1.2, 1), (900, .8, .4)], damp=5, K=16),
 'harp':    dict(p=.33, al=1.3, fc=2600, t60=2.4, hd=.2, nz=.03, body=[(300, 1.2, 1)], damp=0, K=14)}
def bendcurve(kind, t):
    v = np.zeros_like(t)
    if kind is None: return None
    if 's' in kind: v += -2 * np.clip(1 - (t - .05) / .11, 0, 1)
    if 'v' in kind: v += .28 * np.sin(2 * np.pi * 5.1 * (t - .22)) * np.clip((t - .22) / .25, 0, 1) * np.exp(-t * .7)
    if 'p' in kind: s = np.clip((t - .30) / .09, 0, 1) - np.clip((t - .62) / .12, 0, 1); v += 2 * s * s * (3 - 2 * s)
    return v
_pc = {}
def pluck(kind, m, dur, vel, bend=None, rng=None):
    P = PL[kind]; vel = float(np.clip(round(vel * 12) / 12, .08, 1)); dq = round(dur, 2) if P['damp'] else 0
    key = (kind, m, vel, dq, bend)
    if key in _pc: return _pc[key]
    r = np.random.default_rng(hash((m, int(vel * 12), len(kind))) & 0xffff); f = mtof(m)
    t60 = P['t60'] * 2 ** (-(m - 62) / 22); L = min(4.6, t60 * .85); L = min(L, dur + .45) if P['damp'] else L
    n = int(L * SR); t = tt(n); K = max(1, min(P['K'], int(15000 / f))); k = np.arange(1, K + 1)
    a = np.abs(np.sin(np.pi * k * P['p'])) / k ** P['al'] * np.exp(-k * f / (P['fc'] * (.35 + vel))) * bodyg(k * f, P['body'])
    a = a / np.sqrt((a ** 2).sum()); b = bendcurve(bend, t); y = 0
    for det, g in ((1, .75), (1.0009, .35)):
        ph = 2 * np.pi * f * det * (t if b is None else np.cumsum(2 ** (b / 12)) / SR)
        y = y + g * horner(a.astype(np.complex64), np.exp(1j * ph - 6.9 * P['hd'] / t60 * t).astype(np.complex64)).imag
    y = y * (.6 * np.exp(-6.9 * t / t60) + .4 * np.exp(-6.9 * t / (t60 * .3)))
    ns = min(n, 1800); y[:ns] += P['nz'] * filt(r.standard_normal(ns), 'bandpass', [900, 5200]) * np.exp(-tt(ns) * 260) * (.4 + vel)
    y *= np.minimum(1, t / .0012)
    if P['damp']: y *= np.exp(-np.maximum(0, t - dur) * P['damp'] * 1.6)
    q = min(n, 1500); y[-q:] *= np.linspace(1, 0, q); y = (y * vel ** 1.3 * .6).astype(f32); _pc[key] = y; return y
# ---------- struck metal / wood ----------
MD = {'cel': ([1, 2.0, 4.02, 6.9], [1, .22, .16, .05], [2.2, 1.0, .35, .15], .05), 'mbox': ([1, 2.01, 5.42, 9.1], [1, .16, .2, .07], [2.4, .9, .28, .1], .14),
      'bell': ([.5, 1, 1.189, 1.5, 2.0, 2.51, 2.67, 3.01, 4.17, 5.43], [.5, 1, .55, .3, .6, .25, .2, .22, .15, .08], [6, 5, 3.6, 3, 2.4, 1.7, 1.5, 1.2, .8, .5], .03),
      'glass': ([1, 2.76, 5.4, 8.9], [1, .35, .18, .06], [.8, .35, .15, .08], .05)}
def modal(kind, m, vel, rng, sc=1.):
    R, A, T, nz = MD[kind]; f = mtof(m); T = np.array(T) * 2 ** (-(m - 76) / 30) * sc; n = int(min(6, T.max() * .8) * SR); t = tt(n); y = np.zeros(n)
    for i, (r, a, d) in enumerate(zip(R, A, T)):
        if f * r > 17000: continue
        y += a * (.4 + .6 * vel) ** (i * .5) * np.exp(-6.9 * t / d) * (np.sin(2 * np.pi * f * r * t) + .35 * np.sin(2 * np.pi * (f * r * 1.0008 + .25) * t + 1))
    q = 700; y[:q] += nz * filt(rng.standard_normal(q), 'highpass', 2500) * np.exp(-tt(q) * 500)
    y *= np.minimum(1, t / .001); y[-2000:] *= np.linspace(1, 0, 2000); return y * vel ** 1.2 * .4
def taiko(vel, rng, f=60, dec=4.6):
    n = int(1.3 * SR); t = tt(n); ph = 2 * np.pi * np.cumsum(f * (1 + .7 * vel * np.exp(-t * 32))) / SR
    y = np.sin(ph) * np.exp(-t * dec) + .45 * np.sin(1.59 * ph + 1) * np.exp(-t * 9) + .25 * np.sin(2.3 * ph) * np.exp(-t * 14)
    y += .9 * filt(rng.standard_normal(n), 'lowpass', 900) * np.exp(-t * 55) + .25 * filt(rng.standard_normal(n), 'bandpass', [1200, 4200]) * np.exp(-t * 170)
    y = np.tanh(1.5 * y * (.5 + vel * .6)); y[-3000:] *= np.linspace(1, 0, 3000); return y * vel * .7 * np.minimum(1, t / .0015)
def frame(vel, rng, f=128): return taiko(vel, rng, f, 11)[:int(.55 * SR)] * .8
def tek(vel, rng):
    n = 5000; t = tt(n); return vel * (.7 * filt(rng.standard_normal(n), 'bandpass', [1300, 4800]) * np.exp(-t * 75) + .35 * np.sin(2 * np.pi * 420 * t) * np.exp(-t * 70))
def wood(vel, rng, f=980):
    n = 5500; t = tt(n); f *= 1 + .004 * rng.standard_normal(); y = np.sin(2 * np.pi * f * t) * np.exp(-t * 62) + .5 * np.sin(2 * np.pi * f * 2.42 * t) * np.exp(-t * 110)
    y[:500] += .3 * rng.standard_normal(500) * np.exp(-tt(500) * 900); return y * vel * .6
def muyu(vel, rng, f=430):
    n = 9000; t = tt(n); ph = 2 * np.pi * np.cumsum(f * (1 + .12 * np.exp(-t * 60))) / SR; return vel * .7 * (np.sin(ph) * np.exp(-t * 32) + .4 * np.sin(2.7 * ph) * np.exp(-t * 60))
def shaker(vel, rng):
    n = 4000; t = tt(n); return vel * .35 * filt(rng.standard_normal(n), 'bandpass', [5200, 12000]) * np.minimum(1, t / .012) * np.exp(-t * 55)
def cym(vel, rng, dec=5., n=None):
    n = n or int(min(2.5, 9 / dec) * SR); t = tt(n); y = .6 * filt(rng.standard_normal(n), 'highpass', 4200)
    for f in rng.uniform(2300, 9500, 26): y += .16 * np.sin(2 * np.pi * f * t + rng.uniform(0, 6))
    y *= np.exp(-t * dec) * np.minimum(1, t / .002); y[-2000:] *= np.linspace(1, 0, 2000); return y * vel * .3
def swell(vel, rng, dur):
    n = int(dur * SR); t = tt(n) / dur; y = cym(1, rng, .01, n) * t ** 2.6; y[-900:] *= np.linspace(1, 0, 900); return y * vel
def xluo(vel, rng, f=540):  # small opera gong, pitch glides upward
    n = int(1.3 * SR); t = tt(n); ph = 2 * np.pi * np.cumsum(f * (1 + .045 * (1 - np.exp(-t * 7)))) / SR; y = 0
    for r, a, d in ((1, 1, 4), (1.47, .7, 5), (1.93, .5, 6), (2.58, .5, 8), (3.36, .35, 11), (4.4, .25, 16)): y = y + a * np.sin(r * ph + r) * np.exp(-t * d)
    y[-2000:] *= np.linspace(1, 0, 2000); return y * vel * .3 * np.minimum(1, t / .002)
def tam(vel, rng, dur=5):
    n = int(dur * SR); t = tt(n); y = np.zeros(n)
    for f in np.exp(rng.uniform(np.log(70), np.log(1900), 46)): y += (90 / f) ** .35 * np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) * np.exp(-t * (.7 + f / 900)) * (1 - np.exp(-t * (60 / (1 + f / 250))))
    y[-4000:] *= np.linspace(1, 0, 4000); return y * vel * .13
def heart(vel, rng):
    n = int(.8 * SR); y = np.zeros(n)
    for o, g, f in ((0, 1, 58), (.24, .7, 50)):
        q = n - int(o * SR); t = tt(q); y[-q:] += g * np.sin(2 * np.pi * np.cumsum(f * (1 + .5 * np.exp(-t * 40))) / SR) * np.exp(-t * 13) * np.minimum(1, t / .006)
    return np.tanh(1.6 * y) * vel * .8
# ---------- expressive monophonic lines ----------
def saw(K, al): return np.arange(1, K + 1) ** -float(al)
LN = {
 'dizi': dict(h=np.array([1, .5, .5, .3, .2, .17, .12, .07, .05, .03]), port=.009, vib=(5.5, .17), air=.018, nb=.10, atk=.018, eq=[(900, 1, 2), (3300, 1.4, 3)], lp=9000),
 'xiao': dict(h=np.array([1, .2, .24, .05, .06, .02]), port=.016, vib=(4.7, .20), air=.02, nb=.17, atk=.05, eq=[(500, 1, 2)], lp=6000),
 'erhu': dict(h=saw(26, 1.05), port=.030, vib=(5.9, .30), air=.012, nb=.05, atk=.04, eq=[(450, 1.4, 4), (1150, 2, 6), (2600, 2, 3)], lp=5200),
 'cello': dict(h=saw(30, 1.15), port=.028, vib=(5.3, .18), air=.008, nb=.05, atk=.06, eq=[(230, 1.4, 4), (620, 1.6, 3), (1500, 2, 2)], lp=3200),
 'vln': dict(h=saw(26, 1.2), port=.022, vib=(5.6, .20), air=.01, nb=.05, atk=.07, eq=[(500, 1, 2), (2400, 1.5, 3)], lp=5500),
 'bsn': dict(h=saw(24, .8), port=.010, vib=(4.6, .07), air=.01, nb=.03, atk=.018, eq=[(460, 2, 11), (1150, 3, 5)], lp=2200)}
def lsyn(kind, notes, rng, det=0.):  # notes: (sec, dur, midi, vel, orn)
    P = LN[kind]; t0 = notes[0][0]; n = int((notes[-1][0] + notes[-1][1] - t0 + .35) * SR); p = np.full(n, float(notes[0][2])); am = np.zeros(n); vb = np.zeros(n)
    for i, (s, d, m, v, o) in enumerate(notes):
        a = int((s - t0) * SR); e = min(n, a + int(d * SR)); p[a:] = m; x = tt(e - a); D = max(d, .01)
        am[a:e] = v * (.80 + .20 * np.sin(np.pi * np.clip(x / D, 0, 1) ** .8)); leg = i + 1 < len(notes) and notes[i + 1][0] - (s + d) < .06
        c = max(a, e - int((.022 if leg else .05) * SR)); am[c:] = 0 if not leg else v * .55
        if o and 'g' in o: p[a:a + int(.065 * SR)] = m + 2
        if o and 'l' in o: p[a:a + int(.06 * SR)] = m - 2
        if o and 's' in o: q = min(e - a, int(.15 * SR)); p[a:a + q] = m - 2 * (1 - np.linspace(0, 1, q) ** .7)
        if o and 'f' in o: q = min(e - a, int(.16 * SR)); p[e - q:e] = m - 2.5 * np.linspace(0, 1, q) ** 2
        if o and 'M' in o: q = e - a; u = np.linspace(0, 1, q); p[a:e] = m + 7 * np.sin(np.pi * u ** .8)   # meow
        vb[a:e] = np.clip((x - .16) / .4, 0, 1) * min(1, D / .7)
    z0 = P['port']; g = 1 - np.exp(-1 / (z0 * SR)); p = lfilter([g], [1, g - 1], p - p[0]) + p[0]
    w = int(P['atk'] * SR); am = uniform_filter1d(uniform_filter1d(am, w, mode='constant'), w, mode='constant'); vb = uniform_filter1d(vb, 1200)
    drift = np.interp(np.arange(n), np.arange(0, n + 9000, 8000), rng.normal(0, .035, len(np.arange(0, n + 9000, 8000))))
    vr = P['vib'][0] * (1 + 1.2 * drift); p = p + det + drift + P['vib'][1] * vb * np.sin(2 * np.pi * np.cumsum(vr) / SR + rng.uniform(0, 6))
    fq = mtof(p); K = max(1, min(len(P['h']), int(15000 / fq.max()))); h = P['h'][:K] / np.sqrt((P['h'][:K] ** 2).sum()); hc = (h * np.exp(1j * rng.uniform(0, 6, K))).astype(np.complex64)
    nb = uniform_filter1d(rng.standard_normal(n), 260) * 16; br = .72 + .28 * np.clip(am, 0, 1.05)
    y = horner(hc, (br * np.exp(2j * np.pi * np.cumsum(fq) / SR)).astype(np.complex64)).real * (1 + P['nb'] * nb) + P['air'] * filt(rng.standard_normal(n), 'bandpass', [1800, 7500])
    y = y * am
    for q in P['eq']: y = peq(y, *q)
    return filt(y, 'lowpass', P['lp']) * .5
PD = {'str': (1.25, 3000, 26, [(400, 1, 2)]), 'low': (1.2, 1300, 24, [(180, 1, 2)]), 'thin': (1.0, 7000, 9, [(3000, 1, 3)]), 'choir': (1.1, 4200, 24, [(620, 2.5, 9), (1080, 3, 7), (2600, 3, 5), (250, 1, -3)]), 'spic': (1.0, 3200, 26, [(500, 1, 3)])}
def padn(kind, m, dur, vel, atk, rel, rng, voices=3):
    al, lp, K, eq = PD[kind]; n = int((dur + rel) * SR); t = tt(n); f = mtof(m); K = max(1, min(K, int(14000 / f))); a = saw(K, al); a /= np.sqrt((a ** 2).sum()); out = np.zeros((2, n))
    env = np.clip(t / atk, 0, 1); env = env * env * (3 - 2 * env); r = np.clip((dur + rel - t) / rel, 0, 1); env *= r * r * (3 - 2 * r)
    for v in range(voices):
        kx = np.arange(0, n + 14000, 12000); d = np.interp(np.arange(n), kx, rng.normal(0, .05, len(kx))) + (v - (voices - 1) / 2) * .075 + .06 * np.sin(2 * np.pi * rng.uniform(4.6, 5.6) * t + rng.uniform(0, 6))
        s = horner((a * np.exp(1j * rng.uniform(0, 6, K))).astype(np.complex64), np.exp(2j * np.pi * np.cumsum(mtof(m + d)) / SR).astype(np.complex64)).real
        th = (v + .5) / voices * np.pi / 2; out[0] += s * np.cos(th); out[1] += s * np.sin(th)
    for q in eq: out = peq(out, *q)
    return filt(out, 'lowpass', lp) * env * vel * .35
# ---------- loudness ----------
def kw(x): return lfilter([1, -2, 1], [1, -1.99004745, .99007225], lfilter([1.53512486, -2.69169619, 1.19839281], [1, -1.69065929, .73248077], x))
def lufs(x, rel=10, ret=False):
    y = kw(x) ** 2; b = int(.4 * SR); h = b // 4; c = np.cumsum(np.pad(y.sum(0), (1, 0))); i = np.arange(0, max(1, y.shape[1] - b), h); p = (c[np.minimum(i + b, len(c) - 1)] - c[i]) / b
    L = -.691 + 10 * np.log10(p + 1e-12)
    if ret: return L
    g = p[L > -70]
    if not len(g): return -99.
    th = -.691 + 10 * np.log10(g.mean()) - rel; g = p[(L > th) & (L > -70)]; return -.691 + 10 * np.log10(g.mean())
def mkir(rt, seed, dark=1.):
    r = np.random.default_rng(seed); n = int(rt * 1.15 * SR); t = tt(n); F = np.fft.rfftfreq(n, 1 / SR); out = np.zeros((2, n))
    for lo, hi, fac, g in ((90, 300, 1.05, .8), (300, 1200, 1, 1), (1200, 3000, .8, .85), (3000, 6500, .52 * dark, .6), (6500, 13000, .28 * dark, .35)):
        S = np.fft.rfft(r.standard_normal((2, n))); w = np.clip((F - lo * .85) / (lo * .3), 0, 1) * np.clip((hi * 1.15 - F) / (hi * .3), 0, 1); out += g * np.fft.irfft(S * w, n) * np.exp(-6.9 * t / (rt * fac))
    out *= 1 - np.exp(-t * 90); out = np.pad(out, ((0, 0), (int(.016 * SR), 0)))
    for c in (0, 1):
        for d in r.uniform(.008, .07, 9): out[c, int(d * SR)] += r.choice([-1, 1]) * np.exp(-d * 22) * out.std() * 9
    return out / np.sqrt((out ** 2).sum() / 2)
# ---------- harmony helpers ----------
QL = {'': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 7, 10), 'm7': (0, 3, 7, 10), 'maj7': (0, 4, 7, 11), 'add9': (0, 2, 4, 7), '7s': (0, 5, 7, 10), 'm7b5': (0, 3, 6, 10), '6': (0, 4, 7, 9), 'm6': (0, 3, 7, 9), '5': (0, 7), 'dim7': (0, 3, 6, 9)}
def prog(s, tr=0, x=1):
    o = []; b = 0
    for w in s.split():
        c, d = w.split(':'); d = float(d) * x; c, _, bs = c.partition('/'); m = re.match(r'([A-G][#b]?)(.*)', c); r = N(m[1] + '4') + tr; o.append((b, d, ((N(bs + '4') + tr) if bs else r) % 12, [(r + i) % 12 for i in QL[m[2]]])); b += d
    return o
def near(pc, c): return int(round((c - pc) / 12)) * 12 + pc
def voice(pcs, c): return sorted({near(p, c) for p in pcs})
def pool(pcs, lo, hi): return [m for m in range(lo, hi + 1) if m % 12 in pcs]
def chat(P, b):
    for c in P:
        if c[0] <= b + 1e-6 < c[0] + c[1]: return c
    return P[-1]
# ---------- THE THEME (in D; begins on the sixth, opens a fifth like an arm lifting a lantern) ----------
def M(s, b0=0):
    o = []; b = b0
    for w in s.split():
        n, d = w.split(':'); d = float(d)
        if n != '_': o.append((b, d, N(n)))
        b += d
    return o
TH = M('B4:1 F#5:2 E5:.5 F#5:.5 A5:1.5 F#5:.5 E5:2 D5:1 E5:1.5 D5:.5 B4:1 A4:3 A4:.5 B4:.5 D5:1 F#5:2 E5:.5 F#5:.5 B5:1.5 A5:.5 F#5:1 E5:1 G5:1.5 F#5:.5 E5:1 A4:1 D5:4')
THO = TH[:-1] + [(28, 3.5, N('E5'))]                       # unfinished version: only the ending track is allowed to resolve
PA = 'Bm7:4 G:2 A:2 D/F#:4 G:2 A:2 Bm7:4 Gmaj7:2 F#m7:2 Em7:2 A7s:2 '; PAO = PA + 'A7s:2 A:2'; PAC = PA + 'Dadd9:4'
TB = M('F#5:1.5 G5:.5 A5:1 D5:1 E5:1.5 F#5:.5 B4:2 D5:.5 E5:.5 F#5:1 A5:1 B5:1 A5:3 _:1 B5:1.5 A5:.5 F#5:1 A5:1 F#5:1 E5:.5 D5:.5 E5:2 B4:1 D5:1 E5:1 G5:1 F#5:1 E5:3')
PB = 'D:4 Em7:4 Bm7:4 F#m7:4 G:4 D/F#:2 A:2 Em7:4 D/A:1 A:3'
CT = M('D4:3 E4:1 D4:2 C#4:2 A3:2 B3:1 D4:1 B3:2 C#4:1 E4:1 F#4:3 E4:1 D4:2 C#4:2 B3:1 E4:1 D4:1 C#4:1 D4:3')
CB = M('A3:2 F#3:2 G3:2 E4:2 D4:3 B3:1 C#4:3 A3:1 D4:3 B3:1 A3:2 C#4:2 E4:2 D4:1 B3:1 A3:1 C#4:3')
MIN = {6: 5, 1: 0, 11: 10}                                  # D major -> D minor
PMI = 'Bb:4 Gm7:2 A:2 Dm/F:4 F:2 A:2 Bb:4 Gm7:2 Fmaj7:2 Em7b5:2 A7s:2 Dm:4'
def tr(ns, s=0, at=0, mp=None, x=1):
    o = []
    for (b, d, m) in ns:
        if mp: m = m - m % 12 + mp.get(m % 12, m % 12)
        o.append((b * x + at, d * x, m + s))
    return o
def cutb(ns, a, b): return [n for n in ns if a <= n[0] < b]
class Track:
    def __init__(s, bpm, beats, seed=1, rt=2.2, dark=1.):
        s.bpm = bpm; s.beats = beats; s.L = int(round(beats * 60 / bpm * SR)); s.r = np.random.default_rng(seed); s.st = {}; s.cfg = {}; s.log = []; s.rt = rt; s.dark = dark; s.eq = None; s.air = 0.
    def stem(s, name, lev, send=.25, dly=0., pan=0.): s.cfg[name] = (lev, send, dly, pan); s.st[name] = np.zeros((2, s.L), f32)
    def put(s, name, y, sec, pan=None):
        B = s.st[name]; pan = s.cfg[name][3] if pan is None else pan
        if y.ndim == 1: th = (np.clip(pan, -1, 1) + 1) * np.pi / 4; y = np.stack([y * np.cos(th), y * np.sin(th)])
        i = int(round(sec * SR)) % s.L; k = 0; n = y.shape[1]
        while k < n: q = min(n - k, s.L - i); B[:, i:i + q] += y[:, k:k + q]; k += q; i = 0
    def sec(s, b): return b * 60 / s.bpm
    def hz(s, sd=.005): return float(np.clip(s.r.normal(0, sd), -.012, .012))
    def lg(s, name, b, d, m, v): s.log.append((round(b % s.beats, 3), d, m, name, v))
    def pl(s, name, kind, b, d, m, v, pan=None, bend=None): s.lg(name, b, d, m, v); s.put(name, pluck(kind, m, s.sec(d), v * s.r.uniform(.92, 1.06), bend), s.sec(b) + s.hz(), pan)
    def md(s, name, kind, b, m, v, pan=None, sc=1.): s.lg(name, b, 1, m, v); s.put(name, modal(kind, m, v, s.r, sc), s.sec(b) + s.hz(.004), pan)
    def pc(s, name, fn, b, v, pan=None, **k): s.put(name, fn(v * s.r.uniform(.9, 1.06), s.r, **k), s.sec(b) + s.hz(.004), pan)
    def shape(s, ns, v=.8, orn=True):  # phrase dynamics + ornaments
        if not ns: return []
        ms = [n[2] for n in ns]; lo, hi = min(ms), max(ms); o = []
        for i, (b, d, m) in enumerate(ns):
            vv = v * (.80 + .22 * (m - lo) / max(1, hi - lo) + (.05 if b % 4 == 0 else 0)); og = None; pv = ns[i - 1][2] if i else m
            if orn and s.sec(d) >= .7 and m - pv >= 5: og = 's'
            elif orn and s.sec(d) >= .7 and i % 3 == 0: og = 'g'
            elif orn and s.sec(d) >= 1.6: og = 'l'
            o.append((b, d, m, min(vv, 1.), og))
        return o
    def ln(s, name, kind, ns, v=.8, uni=1, pan=None, orn=True, spread=.7):
        ns = s.shape(ns, v, orn) if len(ns[0]) == 3 else ns; seg = []; pn = s.cfg[name][3] if pan is None else pan
        for n in ns: s.lg(name, *n[:4])
        for i, n in enumerate(ns):                         # split at rests so each phrase breathes
            seg.append((s.sec(n[0]) + s.hz(.006), s.sec(n[1]) * (.99), n[2], n[3], n[4]))
            if i + 1 == len(ns) or s.sec(ns[i + 1][0] - n[0] - n[1]) > .3:
                for u in range(uni): s.put(name, lsyn(kind, seg, s.r, 0 if uni == 1 else (u / (uni - 1) - .5) * .16) / uni ** .5, seg[0][0] - .012 + (u * .007), pn + (0 if uni == 1 else (u / (uni - 1) - .5) * 2 * spread))
                seg = []
    def pad(s, name, kind, b, d, ms, v, atk=.7, rel=1.0, voices=3):
        for m in ms: s.lg(name, b, d, m, v); s.put(name, padn(kind, m, s.sec(d), v, atk, rel, s.r, voices), s.sec(b))
    def pads(s, name, kind, P, at, c, v, atk=.6, rel=.9, low=None):
        for (b, d, bs, pcs) in P:
            vv = v if np.isscalar(v) else np.interp(b, [0, P[-1][0] + P[-1][1]], v); s.pad(name, kind, at + b, d, voice(pcs, c), vv, atk, rel)
            if low: s.pad(name, 'low', at + b, d, [near(bs, low)], vv * 1.1, atk, rel, 2)
    def arp(s, name, kind, P, at, beats, step, pat, lo, hi, v, pan=(-.35, .35), bass=True):  # pat: pool indices, None = rest
        b = 0.; i = 0
        while b < beats - 1e-6:
            c = chat(P, b); q = pool(c[3], lo, hi); x = pat[i % len(pat)]
            if x is not None:
                m = q[min(x, len(q) - 1)]; v0 = v if np.isscalar(v) else np.interp(b, [0, beats], v)
                if bass and i % len(pat) == 0: m = near(c[2], lo + 3)
                s.pl(name, kind, at + b, step * 2, m, v0 * (1. if i % len(pat) == 0 else .74 + .12 * (i % 2 == 0)), pan[0] + (pan[1] - pan[0]) * (m - lo) / (hi - lo))
            b += step; i += 1
    def trem(s, name, kind, b, d, m, v, rate=13, pan=None):
        n = max(1, int(s.sec(d) * rate))
        for i in range(n): u = i / n; s.pl(name, kind, b + d * u, d / n, m, v * (.62 + .3 * np.sin(np.pi * (.25 + .7 * u))) * (1.2 if i == 0 else 1), pan)
    def gliss(s, name, kind, b, d, pcs, lo, hi, v, up=True):
        q = pool(pcs, lo, hi); q = q if up else q[::-1]
        for i, m in enumerate(q): u = i / len(q); s.pl(name, kind, b + d * u ** .85, .5, m, v * (.45 + .5 * u), -.5 + u)
    def mix(s, target=-17., loop=True):
        dry = np.zeros((2, s.L)); wet = np.zeros((2, s.L)); rep = {}; d8 = int(s.sec(.75 if s.bpm < 100 else 1.5) * SR)
        for k, B in s.st.items():
            lev, send, dl, _ = s.cfg[k]; l = lufs(np.asarray(B, np.float64))
            if l < -90: continue
            g = 10 ** ((lev - 20 - l) / 20); x = B * g; dry += x; wet += x * send; rep[k] = round(l, 1)
            if dl:
                mo = x.mean(0)
                for i in range(1, 4): wet[i % 2] += np.roll(mo, d8 * i) * dl * .55 ** (i - 1) * 1.2; dry[i % 2] += np.roll(mo, d8 * i) * dl * .55 ** (i - 1) * .5
        ir = mkir(s.rt, 7, s.dark); n = s.L; ir = np.pad(ir[:, :n], ((0, 0), (0, max(0, n - ir.shape[1])))); W = np.fft.rfft(wet) * np.fft.rfft(ir); D = np.fft.rfft(dry); F = np.fft.rfftfreq(n, 1 / SR)
        hp = 1 / np.sqrt(1 + (32 / np.maximum(F, 1e-3)) ** 8); W *= 1 / np.sqrt(1 + (170 / np.maximum(F, 1e-3)) ** 4); X = (D + W) * hp
        if s.eq: X *= np.interp(np.log2(np.maximum(F, 10)), [np.log2(e[0]) for e in s.eq], [10 ** (e[1] / 20) for e in s.eq])
        X *= 10 ** (np.interp(np.log2(np.maximum(F, 10)), np.log2([150, 350, 800, 2000, 4500, 9000, 15000]), [0, -.25, -.1, .35, 1, 1, .6]) * s.air / 20)
        mid = (X[0] + X[1]) / 2; sd = (X[0] - X[1]) / 2 / np.sqrt(1 + (140 / np.maximum(F, 1e-3)) ** 4); x = np.fft.irfft(np.stack([mid + sd, mid - sd]), n); s.rep = rep
        return master(x, target, 'wrap' if loop else 'constant')
def master(x, target, mode='wrap', ceil=-2.0):
    x = x * 10 ** ((target - lufs(x)) / 20)
    e = uniform_filter1d(uniform_filter1d((x ** 2).sum(0), int(.03 * SR), mode=mode), int(.12 * SR), mode=mode); L = 10 * np.log10(e + 1e-9); th = target + 3; g = 10 ** (-np.maximum(0, L - th) * .45 / 20); x = x * g
    for _ in range(3):
        x = x * 10 ** ((target - lufs(x)) / 20); c = 10 ** (ceil / 20); pk = maximum_filter1d(np.abs(x).max(0), 353, mode=mode); g = np.minimum(1, c / np.maximum(pk, 1e-9)); g = uniform_filter1d(minimum_filter1d(g, 353, mode=mode), 353, mode=mode); x = x * g
    return x
PENT = lambda k: [(k + i) % 12 for i in (0, 2, 4, 7, 9)]
# ================= TRACKS =================
def t_title():
    T = Track(75, 80, 11, 2.8); S = T.stem; T.air = 6
    S('flute', 1.5, .42, .10, .12); S('gz', -4, .32, .08); S('gzm', 0, .34, .1, -.2); S('pad', -8, .5); S('cello', -6.5, .3, 0, -.25); S('cel', -10, .5, .25, .4); S('bass', -8, .1); S('pc', -14, .6)
    I = prog('Gmaj7:4 A7s:4'); A = prog(PAO); B = prog(PB); O = prog('Gmaj7:4 A7s:4')
    T.arp('gz', 'guzheng', I, 0, 8, .5, [0, 2, 3, 5, 6, 5, 3, 2], 45, 81, (.45, .6)); T.pads('pad', 'str', I, 0, 62, .5, 1.6, 1.6)
    for b, m in ((2, 'B5'), (3.5, 'F#5'), (6, 'E5'), (7, 'A5')): T.md('cel', 'cel', b, N(m), .5)
    T.arp('gz', 'guzheng', A, 8, 32, .5, [0, 2, 4, 3, 5, 3, 4, 2], 45, 76, (.5, .62)); T.pads('pad', 'str', A, 8, 60, (.45, .7), 1, 1.2)
    th = tr(THO, -12, 8)                                    # first time: guzheng sings an octave low, flute joins for the second phrase
    for i, (b, d, m, v, o) in enumerate(T.shape(cutb(th, 8, 24), .85)): T.pl('gzm', 'guzheng', b, d, m + 12, v, None, 'sv' if o == 's' else 'v' if d >= 1 else None); (d >= 2) and T.pl('gzm', 'guzheng', b + .02, d, m, v * .5)
    T.ln('flute', 'xiao', tr(cutb(THO, 15, 99), 0, 8), .8)
    for b, m in ((21, 'E5'), (21.5, 'F#5'), (22, 'A5'), (22.5, 'B5'), (38.5, 'A5'), (39, 'B5'), (39.5, 'E6')): T.md('cel', 'cel', b, N(m), .55)
    T.ln('cello', 'cello', tr(cutb(CT, 16, 28), 0, 8), .7)
    for (b, d, bs, _) in A: T.pl('bass', 'bass', 8 + b, d, near(bs, 40), .6)
    T.arp('gz', 'guzheng', B, 40, 32, .5, [0, 3, 5, 6, 7, 6, 5, 3], 45, 83, (.55, .75)); T.pads('pad', 'str', B, 40, 64, (.7, .9), .8, 1); T.ln('flute', 'dizi', tr(TB, 0, 40), .82); T.ln('cello', 'cello', tr(CB, 0, 40), .85)
    for (b, d, bs, _) in B: T.pl('bass', 'bass', 40 + b, d, near(bs, 40), .75)
    for b, m in ((53, 'C#6'), (53.5, 'A5'), (54, 'F#5'), (54.5, 'E5'), (55, 'C#5'), (69.5, 'A5'), (70, 'C#6'), (70.5, 'E6')): T.md('cel', 'cel', b, N(m), .5)
    T.gliss('gz', 'guzheng', 39, 1, PENT(2), 57, 88, .5); T.pc('pc', swell, 37.6, .6, dur=1.9); T.md('pc', 'bell', 8, N('B3'), .35); T.md('pc', 'bell', 40, N('D4'), .5)
    T.arp('gz', 'guzheng', O, 72, 8, .5, [0, 2, 3, 5, 6, 5, 3, 2], 45, 81, (.55, .42)); T.pads('pad', 'str', O, 72, 62, (.7, .5), 1, 1.6)
    T.ln('flute', 'xiao', [(73, 1, N('B4'), .5, None), (74, 2, N('F#5'), .55, 's'), (76, 1, N('E5'), .45, None), (77, 2.4, N('D5'), .4, 'l')], pan=.1); T.md('pc', 'bell', 72, N('G3'), .4); return T
def t_s1():
    T = Track(108, 128, 21, 1.5); S = T.stem; T.air = 3
    S('pipa', .5, .16, .05, -.15); S('dizi', 1, .26, .08, .2); S('riff', -5, .14, .06, .3); S('piz', -7, .18); S('bass', -5, .05); S('dr', -6.5, .12); S('wd', -11, .15, 0, .35); S('shk', -17, .1, 0, -.4); S('gg', -12, .3, 0, -.3); S('str', -9, .3); S('gz', -8, .25)
    G = 5; RP = 'G:4 Em7:2 D:2 C:4 D:4'
    RF = [M('D5:.5 E5:.25 D5:.25 B4:.5 D5:.5 A4:.75 B4:.25 G4:.5 E4:.5'), M('G4:.5 A4:.5 B4:.5 D5:.5 A4:1 _:.25 D4:.25 E4:.25 G4:.25'), M('E5:.5 G5:.25 E5:.25 D5:.5 E5:.5 G5:.5 E5:.25 D5:.25 C5:.5 E5:.5'), M('D5:.5 A4:.5 B4:.25 A4:.25 F#4:.5 A4:1 _:.5 A4:.25 B4:.25')]
    def riff(at, v, name='riff', oc=0, bars=4):
        for k in range(bars):
            for (b, d, m) in RF[k % 4]: T.pl(name, 'pipa', at + 4 * k + b, d, m + oc, v * (1 if b % 1 == 0 else .75))
    def groove(at, bars, lv, P, fill=True):
        for k in range(bars):
            a = at + 4 * k; last = fill and k % 4 == 3; c = lambda x: chat(P, 4 * k + x)
            for b, v, f in ((0, 1, 96), (1.5, .5, 128), (2, .8, 96), (3.5, .45, 128)): T.pc('dr', frame, a + b, v * lv, -.05, f=f)
            if lv > .55:
                for b in (1, 3): T.pc('dr', tek, a + b, .6 * lv, .15)
            if last:
                for i, b in enumerate((2.5, 2.75, 3, 3.25, 3.5, 3.75)): T.pc('dr', frame, a + b, (.4 + .1 * i) * lv, -.3 + .12 * i, f=170 - 9 * i)
                T.pc('gg', cym, a + 3.5, .6 * lv, dec=9)
            for b, f in ((.5, 980), (1.5, 1240), (2.5, 980), (2.75, 980), (3.5, 1240)): T.pc('wd', wood, a + b, .7 * lv, f=f)
            for i in range(8): T.pc('shk', shaker, a + i / 2, (.8 if i % 2 else .5) * lv)
            for b in (0, 1.5, 2, 3): x = c(b); r = near(x[2], 40); T.pl('bass', 'bass', a + b, .45 if b != 2 else .8, r if b in (0, 2) else r + 7 if (r + 7) % 12 in x[3] else r, .85 * lv + .1)
            for b in (.5, 1.5, 2.5, 3.5):
                for m in voice(c(b)[3], 62)[:3]: T.pl('piz', 'pizz', a + b, .3, m, .55 * lv + .12, -.45 + .1 * (m - 58))
    P0 = prog(RP); riff(0, .8, 'pipa'); groove(0, 4, .55, P0); T.pc('gg', xluo, 0, .8); T.gliss('gz', 'guzheng', 15, 1, PENT(7), 55, 86, .6)
    A = prog(PAO, G); mel = [(b - .5, d + .5, m) if d >= 2 and b % 4 == 1 else (b, .5, m) if b % 16 == 0 else (b, d, m) for (b, d, m) in tr(THO, -7)]  # pushed, dancing version
    groove(16, 8, .75, A); T.pc('gg', xluo, 16, .6); T.pads('str', 'str', A, 16, 62, .5, .3, .4)
    for (b, d, m, v, o) in T.shape(mel, .9):
        if d >= 1.9: T.trem('pipa', 'pipa', 16 + b, min(d, 3) - .15, m, v)
        else:
            T.pl('pipa', 'pipa', 16 + b, d, m, v, None, 's' if o == 's' else None)
            if d >= 1.5: T.pl('pipa', 'pipa', 16 + b + .75, .25, m, v * .55)
    for at in (29, 45):
        for i, m in enumerate(('D5', 'E5', 'G5', 'A5', 'B5')): T.pl('riff', 'pipa', at + i * .25 + .25, .25, N(m), .6 + .06 * i)
    riff(48, .75, 'riff'); groove(48, 4, .85, P0); T.ln('dizi', 'dizi', [(b + 48, d, m, v, o) for b, d, m, v, o in T.shape(M('B5:1.5 A5:.5 G5:1 D5:1 E5:3 _:1 G5:1.5 A5:.5 B5:1 G5:1 A5:2.5 B5:.25 A5:.25 F#5:1'), .8)])
    B = prog(PB, G); T.pads('str', 'str', B, 64, 64, (.6, .85), .4, .5, 43); T.arp('gz', 'guzheng', B, 64, 32, .25, [0, 2, 3, 4, 5, 4, 3, 2], 50, 79, (.5, .7), bass=False); T.ln('dizi', 'dizi', tr(TB, 5, 64)[:-2] + [(64 + 28, 1, N('B5')), (64 + 29, 2.4, N('A5'))], .8)
    for k in range(8):                                      # half-time bridge
        T.pc('dr', taiko, 64 + 4 * k, .6, f=70); T.pc('dr', tek, 66 + 4 * k, .45); T.pc('wd', muyu, 65.5 + 4 * k, .7); T.pc('wd', muyu, 67 + 4 * k, .5, f=520); c = chat(B, 4 * k); T.pl('bass', 'bass', 64 + 4 * k, 1.8, near(c[2], 40), .8); T.pl('bass', 'bass', 66.5 + 4 * k, 1.2, near(chat(B, 4 * k + 2.5)[2], 40), .6)
    for i in range(12): T.pc('dr', frame, 93 + i * .25, .3 + .05 * i, -.4 + i * .07, f=180 - 6 * i)
    T.pc('gg', swell, 92.5, .8, dur=1.9); T.pc('gg', xluo, 96, .8)
    groove(96, 8, 1., A); T.ln('dizi', 'dizi', tr(mel, 12, 96), .88); T.pads('str', 'str', A, 96, 62, .75, .2, .4)
    for k in range(8):                                      # riff rides over the theme, adapted to each chord
        for i, (st, x) in enumerate(((0, 3), (.5, 4), (.75, 3), (1, 2), (1.5, 3), (2, 4), (2.75, 3), (3, 2), (3.5, 1))): q = pool(chat(A, 4 * k + st)[3], 57, 81); T.pl('riff', 'pipa', 96 + 4 * k + st, .4, q[x], .7 if st % 1 == 0 else .52)
    T.ln('str', 'cello', tr(CT, 5, 96), .7); return T
def sw6(ns): f = lambda b: np.floor(b) + (lambda x: x * 4 / 3 if x < .5 else 2 / 3 + (x - .5) * 2 / 3)(b % 1); return [(f(b), f(b + d) - f(b), m) for (b, d, m) in ns]
def t_s2():
    T = Track(200 / 3, 80, 31, 3.0, .9); S = T.stem; T.air = 9
    S('xiao', 1.5, .45, .12, .12); S('erhu', 1.5, .36, .08, -.12); S('gz', -2.5, .32, .06); S('pad', -9, .5); S('drop', -11, .55, .3, .5); S('bass', -8, .1); S('cello', -8, .35, 0, -.35); S('dr', -12, .35); S('bell', -13, .6)
    I = prog('Dm7:4 Bbmaj7:4'); A = prog(PAO, 3); B = prog(PB, 3); O = prog('Bbmaj7:4 C7s:4'); e = 1 / 3
    T.arp('gz', 'guzheng', I, 0, 8, e, [0, 2, 3, 5, 4, 3], 48, 79, (.42, .58)); T.arp('gz', 'guzheng', A, 8, 32, e, [0, 3, 4, 6, 5, 4, 1, 3, 5, 7, 5, 4], 46, 81, (.5, .62)); T.arp('gz', 'guzheng', B, 40, 32, e, [0, 2, 4, 5, 7, 5, 6, 5, 4, 3, 4, 2], 46, 84, (.55, .74)); T.arp('gz', 'guzheng', O, 72, 8, e, [0, 3, 5, 4, 3, 2], 46, 79, (.6, .42))
    for P, at, v in ((I, 0, .5), (A, 8, (.5, .7)), (B, 40, (.7, .95)), (O, 72, (.7, .5))): T.pads('pad', 'str', P, at, 62, v, 1, 1.2)
    T.ln('xiao', 'xiao', [(a + 8, d, m) for a, d, m in sw6(tr(THO, 3 - 12))], .82); mb = [(a + 40, d, m) for a, d, m in sw6(tr(TB, 3 - 12))]; T.ln('erhu', 'erhu', mb, .82); T.ln('xiao', 'xiao', [(a, d, m + 12) for a, d, m in mb if 56 <= a < 70], .55, orn=False)
    T.ln('cello', 'cello', tr(CT, 3 - 12, 8)[8:], .65); T.ln('cello', 'cello', tr(CB, 3 - 12, 40), .8)
    pent = pool(PENT(5), 77, 94); r = T.r
    for bar in range(40):                                   # rain drops: chord-aware, sparse/dense by section
        P, at = (I, 0) if bar < 4 else (A, 8) if bar < 20 else (B, 40) if bar < 36 else (O, 72); n = 3 if bar < 4 or bar >= 36 else 2 if bar < 20 else 1
        for _ in range(n): st = bar * 2 + r.integers(0, 6) * e; c = chat(P, st - at); q = [m for m in pent if m % 12 in c[3]] or pent; T.md('drop', 'cel' if r.random() < .6 else 'glass', st, int(r.choice(q)), r.uniform(.3, .65), r.uniform(-.8, .8))
    for P, at, n in ((A, 8, 32), (B, 40, 32)):
        for (b, d, bs, _) in P: T.pl('bass', 'bass', at + b, d * .9, near(bs, 41), .65)
        for b in range(0, n, 2): T.pc('dr', frame, at + b, .5 if at == 8 else .7, f=88); T.pc('dr', frame, at + b + 5 * e, .28, .3, f=140); T.pc('dr', tek, at + b + 1, .22, -.3); (b % 8 == 6) and T.pc('dr', muyu, at + b + 1 + e, .4, .4, f=560)
    for b, u in ((38.6, True), (71, False), (7.2, True)): T.gliss('gz', 'guzheng', b, 1.0, PENT(5), 60, 89, .5, u)
    for b, m in ((0, 'D4'), (40, 'F4'), (72, 'Bb3')): T.md('bell', 'bell', b, N(m), .45)
    T.ln('xiao', 'xiao', [(73, 1, N('D5'), .5, None), (74, 1.9, N('A5'), .55, 's'), (76, .67, N('G5'), .45, None), (76.67, 2.6, N('F5'), .42, None)]); return T
def t_s3():
    T = Track(63, 80, 41, 3.8, .8); S = T.stem; T.air = 4; k0 = -2; T.eq = [(40, -4), (90, -3), (250, 0), (1500, 1.5), (5000, 3), (12000, 2)]
    S('erhu', 1, .45, .08, -.05); S('hi', -2.5, .5, .1, .25); S('vln', -3, .45); S('low', -6, .3); S('ost', -8, .25); S('bell', -7, .6, .1); S('star', -10, .6, .3, .4); S('tk', -5, .3); S('tam', -13, .5); S('thin', -14, .6); S('sub', -9, .05)
    I = prog('Dm:8 Bbmaj7:4 A7s:2 A:2', k0); A = prog(PMI, k0); D = prog('Bbmaj7:4 C:4 Dm:4 Gm7:2 A:2', k0); C = prog('Bbmaj7:4 Gm7:2 Fmaj7:2 Em7b5:2 A7:2 Dm:4', k0)
    for P, at, v in ((I, 0, (.5, .6)), (A, 16, (.55, .75)), (D, 48, (.6, 1)), (C, 64, (1, .5))): T.pads('low', 'low', P, at, 50, v, 1.2, 1.4); [T.pad('sub', 'low', at + b, d, [near(bs, 36)], .8, .3, .6, 1) for (b, d, bs, _) in P]
    T.pads('thin', 'thin', I, 0, 86, .4, 2, 2); T.pads('thin', 'thin', D, 48, 82, (.4, .8), 1, 1)
    def ost(P, at, n, v):                                   # low strings rocking ostinato
        for i in range(int(n * 2)):
            b = i * .5; c = chat(P, b); r = near(c[2], 48); q = pool(c[3], r, r + 14); m = (r, q[min(2, len(q) - 1)], q[min(3, len(q) - 1)], q[min(2, len(q) - 1)])[i % 4]; vv = v if np.isscalar(v) else np.interp(b, [0, n], v); T.pad('ost', 'spic', at + b, .3, [m], vv * (1 if i % 4 == 0 else .68), .02, .22, 2)
    ost(prog('Bbmaj7:4 A7s:2 A:2', k0), 8, 8, (.3, .55)); ost(A, 16, 32, (.5, .75)); ost(D, 48, 16, (.7, 1)); ost(C, 64, 12, (1, .5))
    def dr(at, bars, v):
        for k in range(bars):
            a = at + 4 * k; w = np.interp(k, [0, max(1, bars - 1)], v)
            for b, x, f in ((0, 1, 52), (.75, .4, 60), (1.5, .55, 60), (2.5, .75, 52), (3.25, .35, 70), (3.5, .45, 70)): T.pc('tk', taiko, a + b, w * x, (b - 1.7) * .12, f=f)
    T.pc('tk', taiko, 0, .8, f=46); T.pc('tk', taiko, 4, .6, f=46); T.pc('tk', taiko, 8, .7, f=46); T.pc('tk', taiko, 12, .7, f=46); dr(16, 8, (.45, .65)); dr(48, 4, (.7, 1)); dr(64, 3, (1, .7)); T.pc('tk', taiko, 76, .7, f=46)
    for i in range(16): T.pc('tk', frame, 60 + i * .25, .25 + .045 * i, -.6 + i * .08, f=110)
    for b, v in ((0, .7), (48, .6), (64, 1)): T.pc('tam', tam, b, v)
    T.pc('tam', swell, 61, .9, dur=T.sec(3)); mn = tr(TH, k0, 0, MIN)
    for (b, d, m) in cutb(mn, 0, 8): T.md('bell', 'bell', b + 2 if b < 4 else b + 2, m, .5 if d < 1 else .7, .25, .8)
    T.ln('erhu', 'erhu', [(b + 16, d, m) for b, d, m in mn], .85)
    for b in (16, 24, 32, 40): T.md('bell', 'bell', b, near(chat(A, b - 16)[2], 55), .45)
    stars = [m for m in pool([(x + k0) % 12 for x in (2, 5, 7, 9, 0)], 79, 96)]
    for i, b in enumerate(np.arange(28.5, 32, .5)): T.md('star', 'cel', b, stars[(i * 3) % len(stars)], .45, (-1) ** i * .5)
    for i, b in enumerate(np.arange(4, 16, .75)): T.md('star', 'glass', b, [m for m in stars if m % 12 in chat(I, b)[3] or i % 3 == 0][(i * 2) % 3], .35, (-1) ** i * .6)
    for i, s in enumerate((0, 2, 4)): T.ln('hi', 'dizi', tr([(0, 1, N('Bb4')), (1, 2, N('F5')), (3, .5, N('E5') if i == 0 else N('Eb5')), (3.5, .5, N('F5'))], k0 + s, 48 + 4 * i), .7 + .1 * i)   # climbing sequence
    T.ln('hi', 'dizi', tr([(0, 1.5, N('G5')), (1.5, .5, N('A5')), (2, 1.9, N('A5'))], k0, 60), .95); T.ln('vln', 'vln', tr([(0, 4, N('D5')), (4, 4, N('E5')), (8, 4, N('F5')), (12, 2, N('G5')), (14, 2, N('E5'))], k0, 48), .8, uni=4, orn=False)
    T.ln('vln', 'vln', [(b + 48, d, m) for b, d, m in cutb(mn, 16, 32)], .95, uni=4); T.ln('hi', 'dizi', [(b + 48, d, m) for b, d, m in cutb(mn, 20, 28)], .75)
    T.arp('star', 'harp', C, 64, 16, .25, [3, 5, 6, 7, 6, 5, 4, 5], 62, 91, (.8, .3), bass=False); return T
def t_boss():
    T = Track(132, 160, 51, 1.4); S = T.stem; T.air = 5; T.eq = [(40, -3), (100, -1.5), (300, 0), (3000, 1), (12000, 1)]
    S('bsn', -1, .15, 0, .12); S('piz', -3, .15); S('pipa', -3, .15, .04, -.3); S('lead', 1, .3, .06, .05); S('vln', -1.5, .3); S('erhu', -3, .3, .1, -.2); S('ost', -8, .18); S('tk', -3.5, .15); S('wd', -12, .15, 0, .4); S('shk', -17, .1, 0, -.4); S('gg', -10, .3); S('bass', -5, .05); S('low', -9, .3)
    SN = M('A4:.5 _:.5 E5:.5 Eb5:.5 D5:.5 C5:.5 _:1 A4:.5 C5:.5 D5:.5 Eb5:.5 E5:1 _:1 G5:.5 E5:.5 _:.5 Eb5:.5 D5:.5 C5:.5 A4:.5 G4:.5 A4:1 _:.5 E4:.25 G4:.25 A4:.5 _:1.5') + \
         M('C5:.5 _:.5 G5:.5 F#5:.5 F5:.5 E5:.5 _:1 D5:.5 E5:.5 F5:.5 F#5:.5 G5:1 _:1 A5:.5 E5:.5 _:.5 Eb5:.5 D5:.5 C5:.5 B4:.5 C5:.5 G#4:1 B4:.5 D5:.5 E5:1 _:1', 16)
    SP = prog('Am:4 Am:4 Dm7:2 Am:2 Am:4 C:4 G7:4 Am:2 Dm:2 E7:4')
    BL = ['A2 _ C3 _ Eb3 D3 C3 _', 'A2 _ C3 _ E3 Eb3 D3 C3', 'D3 _ F3 _ A2 _ C3 B2', 'A2 _ E2 G2 A2 _ _ _', 'C3 _ E3 _ G3 F#3 F3 _', 'G2 _ B2 _ D3 F3 B2 G2', 'A2 _ C3 _ D3 _ F3 _', 'E2 _ G#2 B2 E3 D3 B2 G#2']
    def bl(at, v):
        for k, s in enumerate(BL):
            for i, n in enumerate(s.split()):
                if n != '_': T.pl('piz', 'pizz', at + 4 * k + i / 2, .4, N(n) + 12, v, -.25); T.pl('bass', 'bass', at + 4 * k + i / 2, .35, N(n), v * .85)
    def dr(at, bars, v, busy=1):
        for k in range(bars):
            a = at + 4 * k
            for i, x in enumerate((1, 0, .35, .75, 0, .4, .8, .3)):
                if x: T.pc('tk', taiko, a + i / 2, v * x, (i - 3.5) * .06, f=58 if x > .6 else 84)
            if busy > 1:
                for b in (.75, 1.25, 2.25, 3.25, 3.75): T.pc('tk', frame, a + b, v * .32, .35, f=150)
            if k % 4 == 3:
                for i in range(6): T.pc('tk', frame, a + 2.5 + i * .25, v * (.4 + .1 * i), -.5 + i * .2, f=190 - 12 * i)
            for b in (1, 3): T.pc('wd', wood, a + b, v * .8, f=820 if b == 1 else 1100)
            for i in range(16): T.pc('shk', shaker, a + i / 4, v * (.8 if i % 4 == 2 else .35))
    # intro: tiptoe
    for k in range(4):
        for i, n in enumerate(BL[k % 2].split()):
            if n != '_': T.pl('piz', 'pizz', 4 * k + i / 2, .4, N(n) + 12, .68 + .06 * k, -.25)
        T.pc('wd', muyu, 4 * k + 3, .5); T.pc('wd', muyu, 4 * k + 3.5, .6, f=520)
    T.pc('tk', taiko, 0, .8, f=52); T.ln('erhu', 'erhu', [(6.5, 1.3, N('E5'), .7, 'M')]); T.ln('erhu', 'erhu', [(14, 1.5, N('A4'), .8, 'M')])
    bl(16, .75); dr(16, 8, .55); T.ln('bsn', 'bsn', [(b + 16, min(d, .42) if d <= .5 else d * .8, m - 12, .85 if b % 1 == 0 else .72, None) for b, d, m in SN])
    bl(48, .85); dr(48, 8, .75, 2); T.ln('bsn', 'bsn', [(b + 48, min(d, .42) if d <= .5 else d * .8, m - 12, .85 if b % 1 == 0 else .72, None) for b, d, m in SN])
    for b, d, m in SN: T.pl('pipa', 'pipa', 48 + b, d, m, .85); (d >= 1) and T.pl('pipa', 'pipa', 48 + b + .5, .4, m, .55)
    for (b, d, bs, pcs) in SP:
        for q in np.arange(.5, d, 1): T.pad('ost', 'spic', 48 + b + q, .16, voice(pcs, 66)[:3], .8, .015, .12, 2)
    T.ln('erhu', 'erhu', [(62.5, 1.3, N('A5') - 5, .75, 'M')]); T.ln('erhu', 'erhu', [(78, 1.5, N('E5'), .85, 'M')]); T.pc('gg', swell, 76, .8, dur=T.sec(4))
    # B: the whole theme, wide and heroic (C major) in augmentation
    A = prog(PAO, -2, 2); dr(80, 16, .95, 2); T.pc('gg', tam, 80, .7); T.pc('gg', cym, 80, 1, dec=2.2); T.pc('gg', cym, 112, .9, dec=2.2); T.pads('low', 'low', A, 80, 55, (.7, 1), .3, .4)
    aug = tr(THO, -2, 80, None, 2); T.ln('lead', 'dizi', [(b, d, m + 12 if False else m) for b, d, m in aug], .9); T.ln('vln', 'vln', aug, .9, uni=4); T.ln('erhu', 'erhu', tr(cutb(CT, 0, 28), -2, 80, None, 2), .7)
    for i in range(128):
        b = i * .5; c = chat(A, b); q = pool(c[3], 57, 76); T.pad('ost', 'spic', 80 + b, .17, [q[(0, 2, 1, 3, 2, 4, 3, 1)[i % 8]]], .95 if i % 8 in (0, 3, 6) else .65, .012, .12, 2)
        if i % 8 in (0, 3, 6): T.pl('bass', 'bass', 80 + b, .6, near(c[2], 38), .9)
        if i % 8 in (2, 4, 7): T.pl('pipa', 'pipa', 80 + b, .3, q[-1 - (i % 3)], .6)
    # transition: drum break, chromatic tiptoe back home
    for i in range(16): T.pc('tk', taiko if i % 3 == 0 else frame, 144 + i / 2, .9 - .03 * i, -.3 + (i % 4) * .2)
    T.pc('gg', xluo, 144, .8); T.ln('bsn', 'bsn', [(144 + i * .5, .4, N('E4') - i, .85 - .02 * i, None) for i in range(8)] + [(148, 1, N('G#3'), .8, None)]); T.ln('erhu', 'erhu', [(149.5, 2.2, N('E5'), .9, 'M')])
    for i, n in enumerate(('E3', 'F3', 'F#3', 'G3', 'G#3', 'B3', 'D4', 'E4')): T.pl('piz', 'pizz', 152 + i / 2, .4, N(n), .6 + .04 * i, -.3 + i * .08)
    for i in range(4): T.pl('piz', 'pizz', 156 + i, .4, N('E3') if i < 3 else N('G#3'), .7 - .1 * i); T.pc('wd', muyu, 156.5 + i, .6, f=430 + 40 * i)
    return T
def t_boss3():
    T = Track(72, 64, 61, 3.4); S = T.stem; T.air = 4; T.eq = [(40, -3), (90, -2), (300, 0), (4000, 1), (12000, 0)]
    S('box', 0, .5, .16, .15); S('thin', -9, .55); S('hrt', -7, .08); S('cello', -1.5, .4, 0, -.2); S('pno', -5, .35, 0, .1); S('low', -9, .4); S('xiao', -3, .5, .12, .3); S('gz', -9, .4, .1)
    for b in range(64): T.pc('hrt', heart, b, (.6 if b % 2 == 0 else .42) + (.3 if 30 <= b < 48 else 0))
    mn = tr(TH, 0, 0, MIN); r = T.r
    I = prog('Dm:8'); A = prog(PMI)
    for b, d, ms, v in ((0, 8, ('A5', 'E6'), .5), (8, 8, ('A5', 'F6'), .45), (16, 8, ('A5', 'E6'), .5), (24, 8, ('Bb5', 'F6'), .55), (32, 6, ('A5', 'E6'), .5), (38, 2, ('A5', 'E6'), .4), (40, 16, ('A5', 'F6'), .4), (56, 8, ('A5', 'D6'), .4)): T.pad('thin', 'thin', b, d, [N(m) for m in ms], v, 1.8, 1.6)
    late = 0                                                # music box running down: notes drop out, timing sags, one wrong gear
    for i, (b, d, m) in enumerate(cutb(mn, 0, 24)):
        if i in (6, 13, 19): continue
        late = .06 * (b % 8) ** 1.25 * (.6 if b < 16 else 1.); T.md('box', 'mbox', 8 + b + late * .5, m + 12, .75 - .012 * b + .1 * (b % 4 == 0)); (b % 4 == 0) and T.md('box', 'mbox', 8.03 + b, near(chat(A, b)[2], 65), .4, -.2)
    for i in range(4): T.md('box', 'mbox', 32 + i * (1 + .22 * i), N('E6') if i % 2 == 0 else N('A5'), .5 - .1 * i)
    T.pads('low', 'low', cutp(A, 8, 24), 8, 50, .5, 1.5, 1.5); D = prog('Dm:4 Em7b5:4 Bbmaj7:4 A7s:2 A:2'); T.pads('low', 'low', D, 40, 50, .7, 1, 1.2)
    T.ln('cello', 'cello', [(b + 40, d, m) for b, d, m in M('F4:1.5 G4:.5 A4:1 D4:1 E4:1.5 F4:.5 Bb3:2 D4:.5 E4:.5 F4:1 A4:1 Bb4:1 A4:2 G4:1 E4:1')], .85); T.ln('xiao', 'xiao', [(33, 1, N('Bb4'), .5, None), (34, 2, N('F5'), .6, 's'), (36, .6, N('E5'), .5, None), (36.6, 2.6, N('D5'), .45, 'f')])
    T.arp('pno', 'piano', D, 40, 16, .5, [0, 2, 3, 4, 3, 2, 3, 1], 45, 74, (.5, .65)); P = prog('Gmaj7:4 Dadd9:4'); T.pads('low', 'str', P, 56, 60, .6, 1.2, 2); T.arp('gz', 'guzheng', P, 56, 7, .5, [0, 2, 3, 4, 5, 4, 3, 2], 50, 79, (.5, .25))  # a glimpse of warmth
    for b, m in ((56, 'B5'), (57.1, 'F#6'), (59.3, 'E6'), (60, 'F#6')): T.md('box', 'mbox', b, N(m), .6)
    return T
def cutp(P, a, b): return [(c[0], c[1], c[2], c[3]) for c in P if a <= c[0] < b]
def t_ending():
    T = Track(80, 120, 71, 2.6); S = T.stem; T.air = 5.5; T.eq = [(40, -2), (200, 0), (4000, .5), (12000, 1)]
    S('flute', 0, .38, .08, .15); S('erhu', -1, .34, .06, -.15); S('vln', -3, .35); S('gz', -6, .3, .05); S('pno', -6, .25); S('pad', -8, .45); S('choir', -7, .5); S('cello', -5, .3, 0, -.3); S('bass', -6, .06); S('cel', -9, .45, .2, .4); S('dr', -8, .22); S('shk', -18, .15, 0, -.4); S('bell', -11, .55); S('gg', -14, .4)
    I = prog('Gmaj7:4 A7s:4'); A = prog(PAC); B = prog(PB.replace('D/A:1 A:3', 'F#m7:2 B7s:2')); E = prog(PAC, 2); O = prog('C#m7:4 A:4 Em7:2 A7s:2 Dadd9:4')
    T.arp('pno', 'piano', I, 0, 8, .5, [0, 2, 3, 4, 5, 4, 3, 2], 45, 76, (.45, .6)); T.pads('pad', 'str', I, 0, 62, .5, 1.6, 1.2); T.gliss('gz', 'guzheng', 6.8, 1.2, PENT(2), 57, 86, .5)
    for b, m in ((1, 'B5'), (2, 'F#6'), (4, 'E6'), (5, 'A5')): T.md('cel', 'cel', b, N(m), .55)
    T.ln('flute', 'xiao', tr(TH, 0, 8), .82); T.arp('gz', 'guzheng', A, 8, 32, .5, [0, 2, 4, 3, 5, 3, 4, 2], 45, 78, (.5, .7)); T.arp('pno', 'piano', A, 8, 32, 1, [0, 2, 3, 2], 45, 69, .5); T.pads('pad', 'str', A, 8, 60, (.55, .8), .8, 1); T.ln('cello', 'cello', tr(CT, 0, 8)[7:], .75)
    def bass(P, at, v):
        for (b, d, bs, pcs) in P:
            r = near(bs, 40); T.pl('bass', 'bass', at + b, min(d, 2.4), r, v)
            if d >= 4: T.pl('bass', 'bass', at + b + 2.5, 1.4, r + 7 if (r + 7) % 12 in pcs else r, v * .75)
    bass(A, 8, .6); bass(B, 40, .75); bass(E, 72, .9)
    def dr(at, bars, v, full):
        for k in range(bars):
            a = at + 4 * k; T.pc('dr', taiko, a, v, f=62); T.pc('dr', frame, a + 1.5, v * .4, .1, f=100); T.pc('dr', frame, a + 2.5, v * .5, f=100); T.pc('dr', tek, a + 2 - (0 if full else 1), v * .4, .2)
            if full: T.pc('dr', taiko, a + 2.5, v * .55, f=70); T.pc('dr', tek, a + 3.5, v * .3, -.2); T.pc('dr', frame, a + 3.75, v * .3, -.2, f=140)
            for i in range(8): T.pc('shk', shaker, a + i / 2, v * (.75 if i % 2 else .45))
    dr(24, 4, .4, False); dr(40, 8, .6, False); dr(72, 8, .9, True)
    for (b, d, m, v, o) in T.shape(tr(cutb(TH, 28, 32), 0, 8)): T.md('bell', 'bell', b, N('D4'), .4)
    T.pc('gg', swell, 37.5, .6, dur=1.9); T.ln('erhu', 'erhu', tr(TB, 0, 40), .85); T.ln('cello', 'cello', tr(CB, 0, 40)[:-2] + [(68, 2, N('A3')), (70, 2, N('B3'))], .85); T.pads('pad', 'str', B, 40, 64, (.7, 1), .6, .8, 45); T.arp('gz', 'guzheng', B, 40, 32, .5, [0, 3, 5, 6, 7, 6, 5, 3], 45, 83, (.6, .8)); T.arp('pno', 'piano', B, 40, 32, .5, [0, 2, 3, 2, 4, 2, 3, 2], 45, 71, .5); T.ln('flute', 'dizi', [(b, d, m, .6, None) for b, d, m in M('F#5:1 A5:1 C#6:1.5 _:.5', 52)] + [(b, d, m, .65, None) for b, d, m in M('G5:.5 A5:.5 B5:1.8', 69)])
    T.pc('gg', swell, 69.3, 1, dur=1.95); T.gliss('gz', 'guzheng', 70.8, 1.2, PENT(4), 52, 90, .7)
    for i in range(6): T.pc('dr', frame, 70.5 + i * .25, .35 + .08 * i, -.4 + i * .15, f=150 - 8 * i)
    # everyone together, a whole tone higher
    e = tr(TH, 2, 72); T.pc('gg', cym, 72, 1, dec=1.8); T.pc('gg', cym, 88, .8, dec=2.2); T.ln('flute', 'dizi', e, .92); T.ln('erhu', 'erhu', [(b, d, m - 12) for b, d, m in e], .85); T.ln('vln', 'vln', e, .85, uni=4); T.ln('cello', 'cello', tr(CT, 2, 72), .85); T.pads('choir', 'choir', E, 72, 64, (.75, 1), .4, .7); T.pads('pad', 'str', E, 72, 60, .95, .4, .7, 45)
    T.arp('gz', 'guzheng', E, 72, 32, .25, [0, 2, 3, 4, 5, 6, 7, 6, 5, 6, 5, 4, 3, 4, 3, 2], 47, 88, .7); T.arp('cel', 'harp', E, 72, 28, .5, [6, 7, 8, 7], 64, 95, .6, bass=False)
    for b in (72, 80, 88, 96, 100): T.md('bell', 'bell', b, near(chat(E, b - 72)[2], 64), .55)
    T.pads('pad', 'str', O, 104, 62, (.8, .45), .9, 1.6); T.arp('pno', 'piano', O, 104, 15, .5, [0, 2, 3, 4, 5, 4, 3, 2], 45, 76, (.65, .35)); T.arp('gz', 'guzheng', O, 104, 12, .5, [0, 3, 5, 4], 47, 80, (.55, .3))
    T.ln('flute', 'xiao', [(104, 1, N('G#5'), .6, None), (105, 1.8, N('E5'), .6, 'l'), (108, 1, N('C#5'), .55, None), (109, 1.8, N('E5'), .55, None), (112, 1.5, N('G5'), .55, 'g'), (113.5, .5, N('F#5'), .5, None), (114, 1, N('E5'), .5, None), (115, 1, N('A4'), .45, None), (116, 3, N('D5'), .5, 'l')]); T.md('bell', 'bell', 116, N('D4'), .4)
    for b, m in ((117, 'A5'), (117.5, 'B5'), (118, 'D6'), (118.5, 'F#6')): T.md('cel', 'cel', b, N(m), .45)
    return T
TR = dict(title=t_title, s1=t_s1, s2=t_s2, s3=t_s3, boss=t_boss, boss3=t_boss3, ending=t_ending)
MEL = {'flute', 'gzm', 'pipa', 'dizi', 'xiao', 'erhu', 'hi', 'vln', 'bsn', 'lead', 'box', 'cello'}
def enc(x, name, br):
    p = subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', br, '-joint_stereo', '1', '-map_metadata', '-1', f'{OUT}/{name}'], input=x.T.astype('<f4').tobytes()); assert p.returncode == 0
def dec(name): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{OUT}/{name}', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True).stdout, '<f4').reshape(-1, 2).T.astype(np.float64)
def bands(x):
    P = (np.abs(np.fft.rfft(x)) ** 2).sum(0); F = np.fft.rfftfreq(x.shape[1], 1 / SR); t = P.sum(); return ' '.join('%5.1f' % (10 * np.log10(P[(F >= a) & (F < b)].sum() / t + 1e-9)) for a, b in ((30, 80), (80, 200), (200, 500), (500, 1200), (1200, 3000), (3000, 7000), (7000, 16000)))
def bake(id):
    T = TR[id](); x = T.mix(-17.); pad = int(.25 * SR); enc(np.concatenate([x[:, -pad:], x, x[:, :pad]], 1), id + '.mp3', '96k'); np.save(f'{TMP}/{id}.npy', x.astype(f32)); json.dump([[float(a) for a in e[:3]] + [e[3], float(e[4])] for e in T.log], open(f'{TMP}/{id}.json', 'w'))
    y = dec(id + '.mp3'); a = int(.12 * SR); n = T.L; w = y[:, a:a + n]; j = np.abs(y[:, a + n - 1:a + n + 1] - y[:, [a - 1, a]]).max(); st = np.abs(np.diff(w)).max(); seam = np.abs(y[:, a:a + 2000] - y[:, a + n:a + n + 2000]).max()
    L = lufs(w, ret=True); secs = [round(float(np.mean(q)), 1) for q in np.array_split(L, 10)]
    # musical check: semitone/m9 clashes of the melody against other stems on beats
    cl = []; ms = [e for e in T.log if e[3] in MEL]
    for b in np.arange(0, T.beats, 1.):
        up = [e for e in T.log if e[0] <= b + .02 < e[0] + e[1] - .1 and e[1] >= .4]
        for p in [e for e in up if e[3] in MEL]:
            for q in up:
                if q is not p and abs(q[2] - p[2]) % 12 in (1, 11) and abs(q[2] - p[2]) < 20 and q[2] < p[2]: cl.append((float(b), p[3], p[2], q[3], q[2]))
    cl = sorted(set(cl)); rg = {k: (min(e[2] for e in ms if e[3] == k), max(e[2] for e in ms if e[3] == k)) for k in {e[3] for e in ms}}
    dens = [sum(1 for e in T.log if i * T.beats / 8 <= e[0] < (i + 1) * T.beats / 8) for i in range(8)]
    r = f'{id:7s} len {n / SR:7.3f}s  LUFS {lufs(w):6.2f}  peak {20 * np.log10(np.abs(y).max()):5.2f}dB  crest {20 * np.log10(np.abs(w).max() / w.std()):4.1f}  wrapjump {j:.4f} (max step {st:.3f}) seamdiff {seam:.4f} corrLR {np.corrcoef(w)[0, 1]:.2f} {os.path.getsize(OUT + "/" + id + ".mp3") // 1024}KB\n   bands {bands(w)}\n   sections {secs}\n   density {dens}  ranges {rg}\n   clashes {len(cl)} {cl[:14]}\n   rawstem {T.rep}'
    return id, n / SR, r
# ================= SFX =================
def st2(y): return np.stack([y, y]) if y.ndim == 1 else y
def rev(y, amt, rt=1.1, tail=.8):
    y = st2(y); n = y.shape[1] + int(tail * SR); I = mkir(rt, 9)[:, :n]; m = n + I.shape[1]; w = np.fft.irfft(np.fft.rfft(y, m) * np.fft.rfft(I, m), m)[:, :n]; o = np.pad(y, ((0, 0), (0, n - y.shape[1]))) + w * amt; o[:, -3000:] *= np.linspace(1, 0, 3000); return o
def lay(dur, *it):
    o = np.zeros((2, int(dur * SR)))
    for e in it: y, at = st2(e[0]), int(e[1] * SR); g = e[2] if len(e) > 2 else 1; n = min(y.shape[1], o.shape[1] - at); o[:, at:at + n] += y[:, :n] * g
    q = min(o.shape[1], 1200); o[:, -q:] *= np.linspace(1, 0, q); return o
def en(n, a, d): t = tt(n); return np.minimum(1, t / a) * np.exp(-np.maximum(0, t - a) * d)
def sfx_all():
    R = np.random.default_rng(99); F = {}; P = lambda m, k='harp', v=.8, d=.6, b=None: pluck(k, N(m) if isinstance(m, str) else m, d, v, b); MO = lambda m, k='cel', v=.8, sc=.8: modal(k, N(m), v, R, sc)
    def whoosh(d, f0, f1, f2, bw=1100, fl=0):
        n = int(d * SR); u = np.linspace(0, 1, n); fc = np.interp(u, [0, .4, 1], [f0, f1, f2]); y = swept(R, fc, bw) * np.sin(np.pi * u ** .7) ** 1.6; return y * (1 + .4 * np.sin(2 * np.pi * fl * u * d) if fl else 1)
    def tone(d, f0, f1, dec, h=(1, .3)):
        n = int(d * SR); ph = 2 * np.pi * np.cumsum(np.geomspace(f0, f1, n)) / SR; return sum(a * np.sin((i + 1) * ph) for i, a in enumerate(h)) * en(n, .003, dec)
    def bp(d, lo, hi, a, dec): n = int(d * SR); return filt(R.standard_normal(n), 'bandpass', [lo, hi]) * en(n, a, dec)
    def crackle(d, k, lo=1500, hi=8000):
        n = int(d * SR); y = np.zeros(n)
        for x in R.uniform(0, .8, k) ** 1.5: i = int(x * n); q = min(n - i, 500); y[i:i + q] += R.uniform(.3, 1) * R.standard_normal(q) * np.exp(-np.arange(q) / R.uniform(20, 90))
        return filt(y, 'bandpass', [lo, hi])
    for i in range(3): F[f'hit{i}'] = lay(.16, (bp(.12, 1100 + 300 * i, 4300 + 500 * i, .002, 42), 0, 1), (tone(.09, 620 + 90 * i, 380, 48), 0, .5), (crackle(.12, 8), .01, .5))
    for i in range(2): F[f'kill{i}'] = lay(.5, (whoosh(.34, 1900, 1100, 280, 700), 0, .9), (tone(.22, 300 + 60 * i, 780, 16), .02, .5), (tone(.12, 700, 1250 + 200 * i, 30), .11, .35), (P(('A4', 'B4')[i], 'pizz'), .02, .6))
    for i in range(2): F[f'spark{i}'] = lay(.22, (modal('glass', 94 + 3 * i, .7, R, .3), 0, .8), (bp(.08, 3500, 10000, .001, 70), 0, .8))
    F['block'] = lay(.24, (bp(.2, 2600, 8500, .004, 26), 0, .8), (tone(.16, 520, 760, 22), 0, .6))
    F['hurt'] = rev(lay(.5, (crackle(.3, 40, 700, 6500), 0, 1.3), (tone(.34, 340, 150, 9, (1, .5, .25)), 0, .7), (frame(.8, R, 90), 0, .7)), .15, .6, .2)
    fl = lambda ns, k='xiao', at=0: lsyn(k, [(a, d, N(m), v, o) for a, d, m, v, o in ns], R)
    F['down'] = rev(lay(1.5, (fl([(0, .28, 'A4', .8, None), (.28, .28, 'F4', .75, None), (.56, .75, 'D4', .7, 'f')]), 0, 1), (whoosh(.9, 2600, 1500, 350, 1300), .2, .5), (taiko(.6, R, 58), .56, .5)), .3, 1.4, .5)
    F['relight'] = rev(lay(1.3, (whoosh(.5, 300, 1500, 2600, 900, 21), 0, .7), *[(MO(m), .12 + .08 * i, .7 + .08 * i) for i, m in enumerate(('D5', 'A5', 'B5', 'F#6'))], (P('D4', 'guzheng'), .1, .6)), .3, 1.4, .5)
    for i in range(2): F[f'dash{i}'] = lay(.4, (whoosh(.36, 650, 2700 + 500 * i, 900, 1500, 34), 0, 1), (whoosh(.3, 240, 480, 200, 200), 0, .5))
    F['cross'] = rev(lay(1.6, (whoosh(.45, 500, 3400, 700, 1500, 30), 0, .8), (taiko(1, R, 54), .06, 1.0), (MO('D5', 'bell', .9, .45), .07, .75), (MO('A5', 'bell', .7, .4), .09, .55), (MO('F#6'), .14, .45), (MO('B6'), .2, .35)), .3, 1.5, .5)
    for i, (a, b) in enumerate((('D5', 'A5'), ('E5', 'B5'), ('F#5', 'D6'), ('A5', 'E6'), ('B5', 'F#6'))): F[f'lamp{i}'] = rev(lay(1.1, (MO(a, 'cel', .9), .015, 1), (MO(b, 'cel', .6), .075, .6), (P(N(a) - 12, 'harp'), .01, .5), (whoosh(.3, 260, 700, 420, 420), 0, .45)), .28, 1.2, .3)
    for i, m in enumerate(('A6', 'B6', 'D7', 'E7', 'F#7')): F[f'shard{i}'] = lay(.32, (MO(N2(m), 'glass', .7, .55), 0, 1), (P(N(m) - 12, 'harp', .5), 0, .4))
    F['heal'] = rev(lay(1.2, *[(P(m, 'harp', .8), .07 * i, .8) for i, m in enumerate(('A4', 'D5', 'E5', 'F#5', 'A5', 'D6'))], (padn('choir', N('D5'), .5, .6, .15, .5, R), .05, .8), (padn('choir', N('A5'), .5, .5, .2, .5, R), .1, .6)), .3, 1.3, .4)
    sn = lambda f: bp(.07, f, f * 2.2, .006, 60) + .3 * tone(.07, f * 1.7, f * 1.9, 40)
    F['cut'] = lay(.34, (sn(2600), 0, .7), (sn(4200), .065, 1.1), (P('F#4', 'pipa', .7, .06, None), .075, .5), (tone(.2, 900, 260, 22), .08, .3))
    F['tele'] = lay(.5, (wood(.8, R, 760), 0, .8), (wood(.9, R, 760), .13, .9), (whoosh(.45, 500, 900, 1900, 260), 0, .35), (tone(.4, 587, 622, 5, (1, .2)), .02, .18))
    # cat voice: glottal source, four vowel filters crossfaded  (mrr-e-a-o-w)
    def cat(d, f0, form, rough=.3, sub=.5):
        n = int(d * SR); u = np.linspace(0, 1, n); jit = uniform_filter1d(R.standard_normal(n), 300) * 12; f = np.interp(u, *f0) * (1 + .012 * jit); ph = np.cumsum(f) / SR; z = np.exp(2j * np.pi * ph) * .93
        s = horner(saw(40, .7).astype(np.complex64), z.astype(np.complex64)).real * (1 + rough * np.sin(np.pi * ph * 1)) * (1 + rough * .8 * np.sin(2 * np.pi * 27 * u * d + jit)) + sub * np.sin(np.pi * ph) + .5 * filt(R.standard_normal(n), 'bandpass', [300, 3000]); V = {'m': (240, 900, 2200), 'e': (420, 1900, 2700), 'a': (820, 1350, 2700), 'o': (480, 820, 2500), 'u': (300, 650, 2200)}; o = np.zeros(n)
        for i, (x, v) in enumerate(form):
            w = np.interp(u, [q[0] for q in form], [float(j == i) for j in range(len(form))]); y = s * .06
            for k, F0 in enumerate(V[v]): y = y + (1, .7, .35)[k] * filt(s, 'bandpass', [F0 * .82, F0 * 1.2], 1)
            o += w * y * (.45 if v == 'm' else 1)
        return o * np.minimum(1, u / .1) * np.clip((1 - u) / .3, 0, 1) ** 1.3
    big = cat(1.9, ([0, .2, .45, .7, 1], [78, 105, 165, 140, 70]), ((0, 'm'), (.18, 'e'), (.42, 'a'), (.75, 'o'), (1, 'u')), .55, .8); F['roar'] = rev(lay(2.0, (np.tanh(big * .9), 0, 1), (taiko(.7, R, 42), .25, .35)), .35, 1.8, .6)
    n = int(1.9 * SR); t = tt(n); pr = np.maximum(0, np.sin(2 * np.pi * 23 * t + .8 * np.sin(2 * np.pi * .7 * t))) ** 2.2; pu = filt(R.standard_normal(n), 'bandpass', [70, 420]) * 1.6 + .5 * np.sin(2 * np.pi * 62 * t) + .25 * filt(R.standard_normal(n), 'bandpass', [600, 1500]); F['purr'] = lay(1.9, (filt(pu * pr, 'lowpass', 1500) * (1 - .35 * np.cos(2 * np.pi * t / .95)) * np.clip(t / .15, 0, 1) * np.clip((1.9 - t) / .3, 0, 1), 0))
    for i in range(2): F[f'paw{i}'] = rev(lay(.7, (taiko(1, R, 44 + 6 * i, 6), 0, 1), (bp(.25, 160, 900, .008, 18), 0, .9), (whoosh(.2, 900, 500, 200, 500), 0, .4)), .2, .8, .3)
    n = int(2.8 * SR); t = tt(n); th = filt(np.cumsum(R.standard_normal(n)) * .02, 'highpass', 35); th = th / th.std(); e = sum(g * np.exp(-np.maximum(0, t - o) * d) * (t >= o) for o, g, d in ((0, 1, 5), (.16, .8, 3), (.5, .7, 1.8), (1.05, .45, 2))); F['thunder'] = lay(2.8, (np.tanh((th * .5 + filt(R.standard_normal(n), 'bandpass', [90, 700]) * 1.2) * uniform_filter1d(e, 900)), 0, 1), (bp(.35, 900, 6000, .002, 14), 0, .5))
    F['bossPhase'] = rev(lay(2.4, (tam(1, R, 2.4), 0, 1.3), (taiko(1, R, 46), 0, .9), (taiko(.8, R, 46), .28, .7), (padn('low', N('D3'), 1.2, .9, .05, 1, R), 0, .8), (padn('low', N('Ab3'), .5, .7, .05, .3, R), .28, .6), (padn('low', N('A3'), .8, .8, .05, .9, R), .75, .7), (swell(.7, R, .7), 0, .5)), .3, 1.8, .5)
    F['talk'] = lay(.2, (bp(.05, 1500, 5000, .003, 80), 0, .5), (P('B4', 'pizz', .6), 0, .7), (P('D5', 'pizz', .6), .06, .7))
    F['segment'] = rev(lay(1.2, (P('A4', 'guzheng', .8), 0, .8), (P('B4', 'guzheng', .8), .11, .8), (P('E5', 'guzheng', .9, .6, 'v'), .22, 1), (wood(.6, R), .22, .4)), .25, 1.2, .3)
    F['ui'] = lay(.09, (wood(.6, R, 1150), 0)); F['ok'] = lay(.45, (P('A4', 'pipa', .7, .12), 0, .7), (P('E5', 'pipa', .8, .3), .07, .9), (wood(.5, R, 900), 0, .5)); F['back'] = lay(.35, (P('E5', 'pipa', .6, .1), 0, .7), (P('A4', 'pipa', .6, .2), .07, .8), (bp(.05, 1200, 4000, .003, 70), 0, .3))
    F['join'] = rev(lay(.9, *[(MO(m), .09 * i, .8) for i, m in enumerate(('D5', 'F#5', 'A5'))], (P('D4', 'guzheng'), 0, .6)), .25, 1, .3); F['leave'] = rev(lay(.8, *[(MO(m, 'cel', .6), .11 * i, .8) for i, m in enumerate(('A5', 'E5', 'B4'))]), .25, 1, .3)
    for i in range(3): F[f'type{i}'] = lay(.055, (bp(.05, 1000 + 250 * i, 3600 + 400 * i, .002, 110), 0, 1), (tone(.04, 260 + 30 * i, 190, 90), 0, .6))
    F['count'] = lay(.25, (muyu(.8, R, 520), 0, 1)); F['upgrade'] = rev(lay(1.4, (sn(2600), 0, .4), (sn(4200), .07, .6), *[(P(m, 'harp', .8), .16 + .06 * i, .8) for i, m in enumerate(('B4', 'D5', 'E5', 'F#5', 'A5', 'B5'))], (MO('F#6'), .55, .7), (MO('B5', 'bell', .6, .4), .55, .5)), .3, 1.4, .4)
    # jingles from the theme
    def jing(bpm, beats, fn, tail=1.3): T = Track(bpm, beats + tail * bpm / 60, 5, 1.7); fn(T); x = T.mix(-15, False); x[:, -int(.5 * SR):] *= np.linspace(1, 0, int(.5 * SR)) ** 1.5; return x
    def j_clear(T):
        T.stem('m', 0, .25, 0, .1); T.stem('p', -2, .2, 0, -.2); T.stem('h', -7, .35); T.stem('d', -5, .15); T.stem('b', -6, .05); T.stem('g', -9, .3); ns = M('B4:.5 F#5:1 E5:.25 F#5:.25 B5:1 A5:.5 F#5:.5 A5:2'); T.ln('m', 'dizi', ns, .9)
        for b, d, m in ns: T.pl('p', 'pipa', b, d, m, .85); (d >= 1) and T.trem('p', 'pipa', b + .25, d - .3, m - 12, .6)
        for (b, d, bs, pcs) in prog('Bm7:2 Gmaj7:1 A7s:1 D:2'): T.pad('h', 'str', b, d, voice(pcs, 62), .8, .06, .5); T.pl('b', 'bass', b, d, near(bs, 40), .9)
        for b, v in ((0, .8), (.75, .5), (1, .7), (2, .9), (2.75, .5), (3, .6), (3.5, .7), (4, 1)): T.pc('d', frame, b, v, f=100)
        T.pc('g', xluo, 0, .7); T.pc('g', cym, 4, 1, dec=3); T.gliss('p', 'guzheng', 3.4, .6, PENT(2), 57, 88, .6)
    def j_win(T):
        T.stem('m', 0, .25); T.stem('b', -6, .1); T.stem('g', -10, .3)
        for b, d, m in M('F#5:.5 A5:.5 B5:.5 E6:1.5'): T.pl('m', 'pipa', b, d, m, .9); T.md('m', 'cel', b, m, .6)
        T.pl('b', 'guzheng', 0, 1, N('D4'), .8); T.pl('b', 'guzheng', 1.5, 1, N('A3'), .8); T.pc('g', xluo, 1.5, .6)
    def j_fail(T):
        T.stem('m', 0, .3); T.stem('h', -8, .4); T.stem('p', -6, .25); T.ln('m', 'bsn', [(0, .7, N('F4'), .8, None), (.75, .7, N('E4'), .75, None), (1.5, .7, N('D4'), .7, None), (2.25, 1.6, N('A3'), .7, 'f')]); T.pad('h', 'low', 0, 1.5, [N('Bb2'), N('F3')], .7, .1, .5); T.pad('h', 'low', 1.5, 2, [N('A2'), N('E3')], .7, .1, .8)
        for b, m in ((0, 'Bb3'), (.75, 'A3'), (1.5, 'F3'), (2.25, 'A2')): T.pl('p', 'pizz', b, .5, N(m), .8)
        T.pc('p', muyu, 3.25, .7); T.pc('p', muyu, 3.6, .5, f=360)
    def j_team(T):
        T.stem('m', 0, .4); T.stem('g', -4, .4); T.stem('h', -8, .4); T.ln('m', 'xiao', [(0, .5, N('B4'), .8, None), (.5, 1, N('F5'), .8, 's'), (1.5, .5, N('E5'), .7, None), (2, 2, N('D5') - 1, .65, 'f')]); T.pc('g', tam, 0, .8); T.pc('g', taiko, 0, .8, f=48); T.pad('h', 'low', 0, 3, [N('G2'), N('D3'), N('Bb3')], .7, .2, 1)
    def j_vic(T):
        T.stem('m', 0, .3, 0, .1); T.stem('v', -3, .3); T.stem('p', -5, .25); T.stem('h', -6, .4); T.stem('d', -5, .15); T.stem('b', -6, .05); T.stem('g', -8, .35); ns = M('B4:.5 F#5:1.5 E5:.5 F#5:.5 B5:1.5 A5:.5 F#5:.5 E5:.5 G5:.75 F#5:.25 E5:.5 A5:.5 D6:3'); T.ln('m', 'dizi', ns, .92); T.ln('v', 'vln', ns, .9, uni=4); P = prog('Bm7:3 Gmaj7:2 F#m7:1 Em7:1 A7s:1 Dadd9:3')
        T.arp('p', 'guzheng', P, 0, 8, .25, [0, 2, 3, 4, 5, 6, 5, 4], 45, 86, .75)
        for (b, d, bs, pcs) in P: T.pad('h', 'choir', b, d, voice(pcs, 64), .8, .1, .6); T.pad('h', 'str', b, d, voice(pcs, 60), .8, .1, .6); T.pl('b', 'bass', b, d, near(bs, 40), .9)
        for b, v in ((0, .9), (1, .6), (2, .7), (3, 1), (4, .6), (5, .8), (6, .8), (6.5, .6), (7, .8), (7.25, .6), (7.5, .8), (7.75, .9), (8, 1)): T.pc('d', taiko, b, v, f=62)
        T.pc('g', swell, 6, .9, dur=T.sec(2)); T.pc('g', cym, 8, 1, dec=1.6); T.md('g', 'bell', 8, N('D5'), .8); T.gliss('p', 'guzheng', 8, .8, PENT(2), 57, 93, .7)
    F['stageClear'] = jing(116, 6, j_clear); F['win'] = jing(126, 3, j_win, .9); F['fail'] = jing(96, 4, j_fail, .8); F['teamDown'] = jing(80, 4, j_team, .8); F['victory'] = jing(112, 11, j_vic, 1.3)
    # rain: circular 6 s bed
    n = 6 * SR; Q = np.fft.rfftfreq(n, 1 / SR); X = np.fft.rfft(R.standard_normal((2, n))) * np.interp(np.log2(Q + 1), np.log2([1, 120, 500, 2500, 7000, 16000, 22050]), [0, .15, .5, .75, .5, .12, 0]); x = np.fft.irfft(X, n) * 1.0
    for _ in range(420): i = int(R.integers(0, n)); f = R.uniform(900, 4200); q = 1300; d = np.sin(2 * np.pi * f * tt(q) * (1 + 3 * tt(q))) * np.exp(-tt(q) * R.uniform(120, 300)) * R.uniform(.1, 1) ** 2 * 1.3; p = R.uniform(.1, .9); ix = (i + np.arange(q)) % n; x[0, ix] += d * p; x[1, ix] += d * (1 - p)
    F['rain'] = x * (1 + .12 * np.sin(2 * np.pi * np.arange(n) / n)); return F
def N2(m): return m
# loudness target (max 100 ms K-weighted, dB) per family
LV = dict(hit=-23, kill=-19, spark=-22, block=-22, hurt=-15, down=-15, relight=-15, dash=-20, cross=-12.5, lamp=-15.5, shard=-20, heal=-16, cut=-16, tele=-19, roar=-11.5, purr=-19, paw=-13, thunder=-14, bossPhase=-12, talk=-23, segment=-17, ui=-22, ok=-18, back=-20, join=-17, leave=-19, type=-27, count=-18, upgrade=-15, stageClear=-12, win=-14, fail=-14, teamDown=-13, victory=-11.5, rain=-25)
def bake_sfx():
    F = sfx_all(); parts = [np.zeros((2, int(.3 * SR)))]; parts[0][:, int(.1 * SR):int(.1 * SR) + 3] = .9; pos = parts[0].shape[1]; tab = {}; rows = []
    for k, x in F.items():
        fam = k.rstrip('0123456789'); y = filt(kw(x), 'highpass', 25); w = 4410; e = uniform_filter1d((y ** 2).sum(0), w, mode='constant'); L = -.691 + 10 * np.log10(e.max() + 1e-12); x = x * 10 ** ((LV[fam] - L) / 20); pk = np.abs(x).max(); c = 10 ** (-2.5 / 20)
        if pk > c: g = np.minimum(1, c / maximum_filter1d(np.abs(x).max(0), 265)); x = x * uniform_filter1d(minimum_filter1d(g, 265), 265)
        x = np.array(x); q = 40; n = x.shape[1]
        if k == 'rain': pad = int(.12 * SR); y = np.concatenate([x[:, -pad:], x, x[:, :pad]], 1); tab[k] = [round((pos + pad) / SR, 5), round(n / SR, 5)]
        else: x[:, :q] *= np.linspace(0, 1, q); y = x; tab[k] = [round(pos / SR, 5), round(n / SR, 5)]
        gap = int(.06 * SR); parts += [y, np.zeros((2, gap))]; pos += y.shape[1] + gap; rows.append((k, n / SR, 20 * np.log10(np.abs(x).max()), LV[fam]))
    x = np.concatenate(parts, 1); np.save(TMP + '/sfx.npy', x.astype(f32)); enc(x, 'sfx.mp3', '96k'); y = dec('sfx.mp3'); json.dump(tab, open(TMP + '/sfx.json', 'w'))
    print('sfx', len(tab), 'sprites', round(pos / SR, 1), 's', os.path.getsize(OUT + '/sfx.mp3') // 1024, 'KB  decoded peak %.2f dB  marker@%d (want %d)' % (20 * np.log10(np.abs(y[:, int(.3 * SR):]).max()), np.abs(y[0, :13000]).argmax(), int(.1 * SR)))
    print('  '.join('%s %.2fs pk%.1f' % (a, b, c) for a, b, c, d in rows))
def pack():
    lens = {k: round(np.load(f'{TMP}/{k}.npy', mmap_mode='r').shape[1] / SR, 6) for k in TR}; tab = json.load(open(TMP + '/sfx.json')); p = ROOT + '/src/audio/audio.js'; s = open(p).read()
    s = re.sub(r'(// <baked>\n).*?(// </baked>)', lambda m: m[1] + 'const MUSIC = ' + json.dumps(lens) + ';\nconst SPR = ' + json.dumps(tab, separators=(',', ':')) + ';\n' + m[2], s, flags=re.S); open(p, 'w').write(s); print('packed')
def report():
    from PIL import Image, ImageDraw
    H = 150; W = 1500; ids = list(TR) + ['sfx']; im = Image.new('RGB', (W, (H + 14) * len(ids))); d = ImageDraw.Draw(im)
    for i, k in enumerate(ids):
        x = np.load(f'{TMP}/{k}.npy').mean(0); nf = 4096; hop = max(1, (len(x) - nf) // W); S = np.stack([np.abs(np.fft.rfft(x[j * hop:j * hop + nf] * np.hanning(nf))) for j in range(W)], 1); fr = np.geomspace(40, 15000, H)[::-1]; S = 20 * np.log10(S[(fr * nf / SR).astype(int)] + 1e-3); v = np.clip((S + 25) / 70, 0, 1); im.paste(Image.fromarray((np.stack([v ** .8, v ** 1.8, .25 * v + .6 * v ** 4 + .1], 2) * 255).clip(0, 255).astype('uint8')), (0, i * (H + 14) + 14)); d.text((4, i * (H + 14) + 1), k, fill='white')
    im.save(TMP + '/spec.png')
if __name__ == '__main__':
    a = sys.argv[1:] or ['music', 'sfx', 'pack', 'report']; ids = [k for k in a if k in TR] or list(TR)
    if 'music' in a:
        with Pool(4) as p:
            for id, l, r in p.imap(bake, ids): print(r, flush=True)
        print('total music KB', sum(os.path.getsize(f'{OUT}/{k}.mp3') for k in TR if os.path.exists(f'{OUT}/{k}.mp3')) // 1024)
    if 'sfx' in a: bake_sfx()
    if 'pack' in a: pack()
    if 'report' in a: report()
