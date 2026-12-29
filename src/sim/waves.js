// Hand-shaped scripts. w.at(t, fn) schedules; formations below. n() scales counts by difficulty.
const F = w => {
  const G = w.G, n = c => Math.max(1, Math.round(c * G.D.cnt)), at = (t, f) => w.items.push({ t, f });
  const mothAt = (t, x, y, vx, vy, hold) => at(t, () => G.moth(x, y, vx, vy, hold));
  const api = {
    at, n, talk: (t, key) => at(t, () => G.talk(key)),
    lamps(t, gap, ys, k = 0) { ys.forEach((y, i) => at(t + i * gap, () => G.lamp(1680, y, (k + i) % 4))); },
    arc(t, c, y = 450, r = 250) { c = n(c); for (let i = 0; i < c; i++) { const a = c > 1 ? -1.3 + 2.6 * i / (c - 1) : 0; mothAt(t, 1660 + Math.cos(a) * 130, y + Math.sin(a) * r, -185, 0, 1.7); } },
    vee(t, c, y = 450) { c = n(c); for (let i = 0; i < c; i++) { const o = i - (c - 1) / 2; mothAt(t, 1660 + Math.abs(o) * 62, y + o * 58, -190, 0, 1.9); } },
    column(t, c, y0 = 180, y1 = 720) { c = n(c); for (let i = 0; i < c; i++) mothAt(t + i * 0.22, 1660, y0 + (y1 - y0) * i / Math.max(1, c - 1), -200, 0, 1.5); },
    pincer(t, c, x = 1000) { c = n(c); for (let i = 0; i < c; i++) mothAt(t + (i >> 1) * 0.2, x + (i >> 1) * 75, i & 1 ? 950 : -50, -40, i & 1 ? -190 : 190, 1.1); },
    left(t, c, y = 450) { c = n(c); for (let i = 0; i < c; i++) mothAt(t + i * 0.12, -60, y + (i - (c - 1) / 2) * 64, 175, 0, 1.2); },
    spiral(t, c, dir = 1) { c = n(c); for (let i = 0; i < c; i++) { const a = dir * i / c * 6.283 - 0.4, x = 800 + Math.cos(a) * 900, y = 450 + Math.sin(a) * 520; mothAt(t + i * 0.2, x, y, -Math.cos(a) * 150 - Math.sin(a) * dir * 130, -Math.sin(a) * 150 + Math.cos(a) * dir * 130, 1.3); } },
    cluster(t, c, y = 450) { c = n(c); for (let i = 0; i < c; i++) { const a = i * 2.4, r = 24 * Math.sqrt(i); mothAt(t, 1690 + Math.cos(a) * r, y + Math.sin(a) * r, -200, 0, 2.6); } },
    snip(t, y = 200, x = 1690) { at(t, () => G.snip(x, y)); },
    cloud(t, ox = 0, y = 130) { at(t, () => G.spawn('cloud', 1720, y, { hy: y, ox })); },
    squid(t, y = 400, x = 1400) { at(t, () => G.spawn('squid', 1720, y, { hx: x, hy: y })); },
    stone(t, y = 450) { at(t, () => G.spawn('stone', 1720, y)); },
    gust(t, x, y = 0, d = 2.6) { at(t, () => G.gust(x, y, d)); },
    thunder(t) { at(t, () => G.ev('thunder', 800, 80)); },
    gate(t, ok, idle) { w.items.push({ t, gate: ok, idle }); },
    end(t) { w.end = t; },
  };
  return api;
};
const S0 = { scrollV: 95, dark: 0.1, rain: 0 }, S1 = { scrollV: 110, dark: 0.18, rain: 0.6 }, S2 = { scrollV: 105, dark: 0.75, rain: 0 };
export const SEGS = [
  [
    { ...S0, scrollV: 75, run(w, G) {
      w.talk(0.8, 'move'); w.at(0.1, () => { G.lamp(1050, 480, 0); G.lamp(1420, 380, 1); }); w.talk(5, 'lamp'); w.lamps(4, 4, [560, 360], 2);
      w.gate(8.5, () => G.segLit > 0, () => G.lamp(1660, 340 + G.rnd() * 260, 1));
      w.lamps(9.2, 3.3, [480, 640, 330, 520, 420], 1); w.vee(11.5, 3, 450); w.talk(12.4, 'moth'); w.arc(18, 4, 430, 170); w.vee(24, 5, 500); w.end(27);
    } },
    { ...S0, run(w) {
      w.lamps(0.5, 3.8, [420, 620, 340, 540, 660, 380, 500, 600]); w.vee(2, 5, 400); w.column(7, 6); w.arc(12.5, 6, 500, 240); w.pincer(19, 8); w.column(25, 5, 700, 250); w.spiral(29.5, 8); w.end(33);
    } },
    { ...S0, run(w) {
      w.talk(1, 'dash'); w.lamps(1, 4, [500, 360, 640, 440, 560, 330, 600], 2); w.cluster(2.5, 7, 420); w.cluster(9, 8, 600); w.vee(13.5, 5, 250); w.pincer(18, 10, 900); w.cluster(23.5, 9, 330); w.left(26, 4, 560); w.arc(30, 8, 450, 280); w.end(33);
    } },
    { ...S0, scrollV: 110, run(w) {
      w.talk(1.4, 'snip'); w.lamps(0.5, 4.2, [560, 380, 640, 460, 340, 600, 480], 1); w.snip(1.2, 250); w.vee(7, 5, 520); w.snip(11, 180); w.snip(12, 700); w.column(17, 6); w.snip(21, 420); w.arc(23.5, 6); w.snip(26.5, 160); w.snip(27.3, 740); w.end(31);
    } },
    { ...S0, scrollV: 0, dark: 0.25, set: 'queen', talk: 'queen' },
  ],
  [
    { ...S1, run(w) {
      w.talk(0.8, 'rain'); w.lamps(0.5, 4, [520, 400, 620, 460, 560, 380, 640]); w.vee(2.5, 5, 560); w.cloud(6, 60); w.talk(7.5, 'cloud'); w.column(13, 6, 300, 760); w.cloud(17, -170); w.cloud(18, 230, 150); w.arc(23, 7, 520, 230); w.cloud(28, 0); w.pincer(29, 6); w.end(34);
    } },
    { ...S1, run(w) {
      w.talk(2.2, 'squid'); w.lamps(0.5, 4.2, [440, 620, 360, 540, 660, 420, 580], 3); w.squid(1.2, 430); w.vee(8.5, 5, 600); w.squid(12, 250); w.squid(12.8, 640, 1460); w.left(18, 5, 400); w.squid(21, 450); w.cloud(22, 0); w.cluster(27, 8, 620); w.end(33);
    } },
    { ...S1, rain: 0.9, scrollV: 150, run(w) {
      w.talk(1.4, 'gust'); w.lamps(0.5, 3.4, [480, 620, 380, 560, 440, 640, 360, 520], 1); w.gust(1.6, -190); w.vee(5, 6, 420); w.snip(8, 640); w.gust(11, 190, -40); w.left(11.5, 6); w.thunder(15.5); w.snip(16, 200); w.snip(16.9, 720); w.gust(20.5, -160, 90); w.column(21, 7); w.snip(26, 300); w.cluster(27, 8, 500); w.gust(29, 0, -150); w.end(34);
    } },
    { ...S1, rain: 1, scrollV: 135, run(w) {
      w.lamps(0.5, 3.9, [500, 640, 380, 580, 440, 620, 520, 360, 560], 2); w.thunder(1); w.squid(1.5, 300); w.pincer(5, 7); w.cloud(9, 80); w.snip(11, 680); w.vee(14, 5, 560); w.thunder(18); w.squid(18.5, 600, 1450); w.squid(19, 260, 1450); w.gust(22, -150); w.snip(24, 200); w.spiral(28, 10); w.cloud(31, -60); w.snip(33, 740); w.end(37);
    } },
    { ...S1, scrollV: 0, rain: 0.4, dark: 0.25, set: 'crab', talk: 'crab' },
  ],
  [
    { ...S2, dark: 0.7, run(w) {
      w.talk(0.8, 'dark'); w.lamps(0.4, 3.3, [420, 600, 340, 540, 660, 400, 500, 620, 360]); w.vee(3, 6, 400); w.spiral(9, 9); w.column(15, 7, 740, 160); w.left(19, 5); w.cluster(20, 7, 300); w.pincer(26, 10, 850); w.arc(31, 8); w.end(34);
    } },
    { ...S2, run(w) {
      w.talk(3.4, 'stone'); w.lamps(0.5, 4.2, [540, 360, 620, 440, 580, 340, 500, 640], 1); w.stone(1, 450); w.vee(8, 6, 300); w.stone(12, 260); w.stone(13.5, 660); w.left(18, 6, 450); w.snip(21, 180); w.stone(24, 450); w.arc(27, 8, 450, 300); w.end(34);
    } },
    { ...S2, dark: 0.85, run(w) {
      w.lamps(0.5, 4, [480, 640, 360, 560, 420, 620, 500, 380, 600], 2); w.squid(1, 260); w.stone(2.5, 560); w.snip(7, 700); w.vee(10, 7, 400); w.squid(14, 620, 1450); w.squid(14.8, 220, 1450); w.stone(18, 420); w.snip(21, 160); w.snip(22, 740); w.pincer(26, 9); w.squid(28, 430); w.end(36);
    } },
    { ...S2, dark: 0.9, scrollV: 140, run(w) {
      w.talk(0.8, 'mix'); w.lamps(0.5, 3.3, [420, 600, 340, 520, 660, 400, 560, 360, 620, 480, 540], 3); w.spiral(2, 9); w.snip(6, 250); w.squid(7, 560); w.stone(11, 300); w.column(13, 7); w.cloud(16, 60); w.snip(18, 720); w.snip(19, 180); w.left(22, 6); w.squid(24.5, 260, 1460); w.squid(25, 640, 1460); w.stone(28, 520); w.pincer(31, 10, 800); w.snip(35, 450); w.arc(36, 9); w.end(40);
    } },
    { ...S2, scrollV: 40, dark: 0.7, set: 'whale', talk: 'whale' },
  ],
  [
    { scrollV: 0, dark: 0.15, rain: 0, set: 'cat1', talk: 'cat1' },
    { scrollV: 0, dark: 0.35, rain: 0, set: 'cat2', talk: 'cat2' },
    { scrollV: 0, dark: 1, rain: 0, set: 'cat3', talk: 'cat3', talk2: 'cat3b' },
  ],
];
export function build(G, stage, seg) { const w = { G, items: [], end: 0 }, d = SEGS[stage][seg]; if (d.run) { d.run(F(w), G); w.items.sort((a, b) => a.t - b.t); } return w; }
