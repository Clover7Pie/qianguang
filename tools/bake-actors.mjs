// node tools/bake-actors.mjs [lan ink cat por icon]  → assets/actors/<group>.webp + actors.json
import { root } from './node-env.mjs';
import { pack } from './bake-actors.lib.mjs';
import { writeFile, readFile } from 'node:fs/promises';
const G = { lan: ['bakeLan', 2048, 86], ink: ['bakeInk', 2048, 84], cat: ['bakeCat', 2048, 80], por: ['bakePor', 2400, 82], icon: ['bakeIcon', 1200, 84] };
const dir = root + 'assets/actors/', want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(G);
for (const g of want) { const [fn, W, q] = G[g], t = Date.now(), m = await import(`./bake-actors.${g}.mjs`), r = await m[fn](), masks = r.__masks; delete r.__masks; const p = pack(r, W), b = await p.c.encode('webp', q); await writeFile(dir + g + '.webp', b);
  let meta = { sheets: {}, masks: {} }; try { meta = JSON.parse(await readFile(dir + 'actors.json', 'utf8')); } catch { } meta.sheets[g] = p.m; if (masks) Object.assign(meta.masks, masks); await writeFile(dir + 'actors.json', JSON.stringify(meta)); console.log(g, p.c.width + 'x' + p.c.height, (b.length / 1024 | 0) + 'KB', Date.now() - t + 'ms'); }
