// import this FIRST in any Node script that uses game code
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
export const root = fileURLToPath(new URL('..', import.meta.url));
globalThis.__PLAT = { makeCanvas: createCanvas, loadImg: n => loadImage(root + 'assets/' + n), loadBin: async n => { const b = await readFile(root + 'assets/' + n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); } };
GlobalFonts.registerFromPath(root + 'assets/fonts/LXGWWenKaiTC-Regular.ttf', 'LXGW WenKai TC');
GlobalFonts.registerFromPath(root + 'assets/fonts/LXGWWenKaiTC-Bold.ttf', 'LXGW WenKai TC');
GlobalFonts.registerFromPath(root + 'assets/fonts/NotoSerifTC.ttf', 'Noto Serif TC');
export async function savePNG(canvas, path) { await writeFile(path, await canvas.encode('png')); }
export { createCanvas };
