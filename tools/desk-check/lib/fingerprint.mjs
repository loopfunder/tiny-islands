// A City-style shape fingerprint with whole-island symmetries. Exact box
// coverage is represented by signed corner events: a shared face contributes
// opposite signs which cancel. This makes subdivision invisible.
import { createHash } from 'node:crypto';

function remap(b, sx, sz, swap) {
  const [a, c] = sx === 1 ? [b.x0, b.x1] : [-b.x1, -b.x0];
  const [d, e] = sz === 1 ? [b.z0, b.z1] : [-b.z1, -b.z0];
  return swap ? { ...b, x0: d, x1: e, z0: a, z1: c } : { ...b, x0: a, x1: c, z0: d, z1: e };
}

function mark(events, key, sign) {
  events.set(key, (events.get(key) ?? 0) + sign);
}

function markBox(events, b, x, z) {
  const xs = [b.x0-x, b.x1-x];
  const zs = [b.z0-z, b.z1-z];
  const ys = [b.y0, b.y1];
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      for (let k = 0; k < 2; k++) {
        const key = `box|${xs[i]},${ys[j]},${zs[k]}`;
        mark(events, key, (i+j+k) % 2 === 0 ? 1 : -1);
      }
    }
  }
}

// Input has passed the <=32 shape budget. At most eight passes over these
// shapes, each producing at most eight events per shape.
export function shapeFingerprint(land, props) {
  let canonical;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (const swap of [false, true]) {
        const ground = land.map(b => remap(b, sx, sz, swap));
        const anchorX = Math.min(...ground.map(b => b.x0));
        const anchorZ = Math.min(...ground.map(b => b.z0));
        const events = new Map();
        const lines = [];
        for (const b of ground) markBox(events, b, anchorX, anchorZ);

        for (const { part, box } of props) {
          const b = remap(box, sx, sz, swap);
          if (part.shape === 'box') {
            markBox(events, b, anchorX, anchorZ);
            continue;
          }
          const x = (b.x0 + b.x1) / 2 - anchorX;
          const z = (b.z0 + b.z1) / 2 - anchorZ;
          if (part.shape === 'prism') {
            // Only identical gable cross sections cancel at a shared ridge end.
            const alongX = ((part.rotation_y ?? 0) % 180 === 90) !== swap;
            const section = ['gable', alongX ? 'x' : 'z', alongX ? z : x,
              b.y0, part.size[0], part.size[1]].join('|');
            mark(events, section + '|' + (alongX ? b.x0-anchorX : b.z0-anchorZ), 1);
            mark(events, section + '|' + (alongX ? b.x1-anchorX : b.z1-anchorZ), -1);
          } else if (part.shape === 'cylinder' || part.shape === 'cone') {
            const cone = part.shape === 'cone';
            const bottom = cone ? part.size[0] : part.size[1];
            const top = cone ? 0 : part.size[0];
            // Linear profiles may meet only at the same radius and slope.
            // Inputs are small integers, so distinct slopes differ by at
            // least 1/(32*32), well above double precision.
            const slope = (top-bottom)/(b.y1-b.y0);
            const axis = `round|${x},${z}|${slope}`;
            mark(events, `${axis}|${b.y0},${bottom}`, 1);
            mark(events, `${axis}|${b.y1},${top}`, -1);
          } else {
            lines.push(`sphere|${part.size[0]}|${x},${b.y0},${z}`);
          }
        }
        for (const [key, count] of events) if (count) lines.push(`${key}|${count}`);
        const form = lines.sort().join('\n');
        if (canonical === undefined || form < canonical) canonical = form;
      }
    }
  }
  return createHash('sha256').update(`tiny-islands geometry v2\n${canonical}`).digest('hex');
}
