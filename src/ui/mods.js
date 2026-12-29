// Collects the other owners' modules behind one object so tests can swap any of them.
export function makeMods(M) {
  const fx = M.fx.fx || M.fx;
  return { sim: M.sim, scene: M.scene.scene || M.scene, fx: { event: (e, s) => fx.event(e, s), drawThread: M.fx.drawThread || fx.drawThread, raw: fx }, frame: M.frame, lanterns: M.lanterns, enemies: M.enemies, boss: M.boss, portraits: M.portraits, icons: M.icons, audio: M.audio.audio || M.audio, loadScenes: M.scene.loadScenes, loadActors: M.lanterns.loadActors };
}
export async function loadAll(app, extra = []) { // progress 0..1 on the lantern
  const p = [0, 0, 0, 0], w = [.35, .3, .3, .05], up = i => v => { p[i] = Math.max(p[i], Math.min(1, +v || 0)); app.prog = p.reduce((a, x, k) => a + x * w[k], 0); }, m = app.mods;
  const J = [m.loadScenes?.(up(0)), m.loadActors?.(up(1)), Promise.resolve(m.audio.load?.(up(2))).catch(e => app.env.log?.(e)), Promise.all(extra)];
  await Promise.all(J.map((j, i) => Promise.resolve(j).then(() => up(i)(1)))); m.audio.setVol?.({ music: app.set.music, sfx: app.set.sfx });
}
