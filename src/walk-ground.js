import { bounds, dock } from './geometry.js';

// All coordinates here are local to the island. Height is the top of a terrain
// block or dock. Returning null keeps the walker out of water and solid props.
export function walkHeight(island, x, z) {
  const deck = dock(island.dock);
  const under = (cx, cz, width, depth) => Math.abs(x-cx) <= width/2 && Math.abs(z-cz) <= depth/2;
  let height = under(deck.position[0], deck.position[2], deck.size[0], deck.size[2]) ? 2 : null;
  for (const {position:[cx,cz], size:[width,h,depth]} of island.land) {
    if (under(cx,cz,width,depth)) height = Math.max(h,height ?? 0);
  }
  if (height === null) return null;
  for (const prop of island.primitives) {
    const b = bounds(prop);
    if (b.y1 <= height+.1 || b.y0 >= height+1.65) continue;
    if (x > b.x0/2-.12 && x < b.x1/2+.12 && z > b.z0/2-.12 && z < b.z1/2+.12) return null;
  }
  return height;
}
