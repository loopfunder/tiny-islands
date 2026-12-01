// Shared exact geometry. The viewer uses the same dock and dimensions as the checker.
export const SIDES = Object.freeze(['north', 'east', 'south', 'west']);
export const SIDE_VECTOR = Object.freeze({
  north: Object.freeze([0, -1]), east: Object.freeze([1, 0]),
  south: Object.freeze([0, 1]), west: Object.freeze([-1, 0]),
});
export const HALF_TILE = 16;
export const INNER_EDGE = 15;
export const COLUMNS = 6;
export const SLOT_COUNT = 33;
export const PITCH = 43;
export const SHAPE_ARITY = Object.freeze({ box: 3, prism: 3, cylinder: 3, cone: 2, sphere: 1 });

const ID = /^i(?:00[1-9]|0[12][0-9]|03[0-3])$/;
const AUTHOR = /^~?[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

export const islandId = number => `i${String(number).padStart(3, '0')}`;
export const isIslandId = id => typeof id === 'string' && id.length === 4 && ID.test(id);

export function dock(side) {
  const [dx, dz] = SIDE_VECTOR[side];
  return {
    size: dx ? [6, 1, 4] : [4, 1, 6],
    position: [13 * dx, 1, 13 * dz],
    tip: [HALF_TILE * dx, 2, HALF_TILE * dz],
  };
}

// Rectangular envelope. Horizontal units are doubled, vertical units are metres.
export function bounds(part) {
  const [a, b, c] = part.size;
  const [x, y, z] = part.position;
  let w = a, h = b, d = c;
  if (part.shape === 'cylinder') {
    w = d = 2 * Math.max(a, b);
    h = c;
  } else if (part.shape === 'cone') {
    w = d = 2 * a;
  } else if (part.shape === 'sphere') {
    w = d = h = 2 * a;
  } else if ((part.rotation_y ?? 0) % 180 !== 0) {
    [w, d] = [d, w];
  }
  return { x0: 2*x-w, x1: 2*x+w, z0: 2*z-d, z1: 2*z+d, y0: y, y1: y+h };
}

export function islandCenter(id) {
  if (!isIslandId(id)) return null;
  const n = Number(id.slice(1)) - 1;
  return { x: (n % COLUMNS) * PITCH, z: Math.floor(n / COLUMNS) * PITCH };
}

export function authorLine(author) {
  if (typeof author !== 'string' || author.trim() !== author || author === 'unknown' || !AUTHOR.test(author)) return 'Builder unlisted';
  return author.startsWith('~') ? `Built by ${author.slice(1)}` : `Built by @${author}`;
}

export function registryEntries(index) {
  if (!Array.isArray(index?.islands)) return [];
  const entries = new Map();
  for (const e of index.islands.slice(0, SLOT_COUNT)) {
    if (!isIslandId(e?.id) || entries.has(e.id) || e.file !== `islands/${e.id}.json`) continue;
    const author = authorLine(e.author) === 'Builder unlisted' ? 'unknown' : e.author;
    entries.set(e.id, { id: e.id, file: e.file, title: typeof e.title === 'string' ? e.title.slice(0, 60) : e.id, author });
  }
  return [...entries.values()].sort((a,b) => a.id.localeCompare(b.id));
}

export function ferryRoutes(islands) {
  const byLocation = new Map(islands.map(i => {
    const { x, z } = islandCenter(i.id);
    return [`${x},${z}`, i];
  }));
  const routes = [];
  for (const island of islands) {
    const { id, dock: side } = island;
    const { x, z } = islandCenter(id);
    const [dx, dz] = SIDE_VECTOR[side];
    const [tipX, tipY, tipZ] = dock(side).tip;
    const neighbour = byLocation.get(`${x + dx*PITCH},${z + dz*PITCH}`);
    const opposite = SIDES[(SIDES.indexOf(side) + 2) % 4];
    const connected = neighbour?.dock === opposite;
    if (connected && neighbour.id < id) continue;
    const from = [x + tipX, tipY, z + tipZ];
    const distance = connected ? PITCH - 2*HALF_TILE : 7;
    const to = [from[0] + dx*distance, tipY, from[2] + dz*distance];
    routes.push({ ids: connected ? [id, neighbour.id] : [id], from, to, connected });
  }
  return routes;
}
