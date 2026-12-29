// Platform shim: the same game code runs in the browser and in Node (@napi-rs/canvas).
const P = globalThis.__PLAT || null;
const A = () => globalThis.__ASSETS || null; // name -> data URL, injected by tools/build.mjs
export const isNode = !!P;
export function makeCanvas(w, h) {
  if (P) return P.makeCanvas(Math.max(1, w | 0), Math.max(1, h | 0));
  const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c;
}
export async function loadImg(name) { // name relative to assets/, e.g. 'scenes/s1_0.webp'
  if (P) return P.loadImg(name);
  const im = new Image(); im.src = (A() && A()[name]) || 'assets/' + name; await im.decode(); return im;
}
export async function loadBin(name) { // -> ArrayBuffer
  if (P) return P.loadBin(name);
  const d = A() && A()[name];
  if (d) { const s = atob(d.slice(d.indexOf(',') + 1)); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }
  return (await fetch('assets/' + name)).arrayBuffer();
}
