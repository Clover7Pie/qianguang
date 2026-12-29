// ACTOR: upgrade icons, red window-flower paper cuts over gold.
import { spr, SPR } from './lanterns.js';
export function drawUpgradeIcon(ctx, id, x, y, size) { const q = SPR['ic_' + id]; if (q) spr(ctx, 'ic_' + id, x, y, size / Math.max(q.w, q.h)); }
