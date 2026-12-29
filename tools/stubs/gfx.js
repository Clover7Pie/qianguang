export const scene = { set(id) { this.id = id; }, back(c, V) { const g = c.createLinearGradient(0, 0, 0, 900); const [a, b] = { ending: ['#5a5a92', '#e09a6a'], s2: ['#10302f', '#2c5a52'], s3: ['#140f2c', '#3a2c5a'] }[this.id] || ['#0e1a38', '#33486a']; g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(V.x, 0, V.w, 900); }, front() { } };
export const loadScenes = async p => p?.(1), loadActors = async p => p?.(1);
export const fx = { event() { }, update() { }, draw() { }, shake: () => ({ x: 0, y: 0 }) };
export function drawThread(c, p, q, s) { c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = `rgba(255,205,120,${.2 + s * .8})`; c.lineWidth = 2 + s * 5; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke(); c.restore(); }
export const CHAR_COL = { koi: '#ff6a3d', crane: '#bfe9ff', fox: '#ffc247', dragon: '#6fe0a0' };
export function createRig(ch) { const s = { x: 0, y: 0 }; return { update(dt, o) { Object.assign(s, o); }, draw(c, o) { c.save(); c.globalAlpha *= .3 + .7 * (o.lit ?? 1); c.fillStyle = CHAR_COL[ch]; c.beginPath(); c.ellipse(s.x, s.y, 60, 32, 0, 0, 6.3); c.fill(); c.restore(); } }; }
export function drawWorld(c, V, st) { scene.back(c, V); for (const t of st.threads) drawThread(c, st.players[t.a], st.players[t.b], t.str); for (const p of st.players) { c.fillStyle = CHAR_COL[p.char]; c.beginPath(); c.ellipse(p.x, p.y, 60, 32, 0, 0, 6.3); c.fill(); } }
const dot = (c, x, y, r, k) => { c.fillStyle = k; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill(); };
export const drawEnemy = (c, e) => dot(c, e.x, e.y, e.r, '#0a0a18'), drawLamp = () => { }, drawShard = () => { }, drawBullet = () => { }, drawBoss = () => { };
export const drawPortrait = (c, w, x, y, s) => dot(c, x, y, s * .4, CHAR_COL[w] || '#887'), drawUpgradeIcon = (c, id, x, y, s) => dot(c, x, y, s * .4, '#d8432f');
export const audio = { unlock() { }, load: async p => p?.(1), music() { }, sfx() { }, loop() { }, setVol() { } };
