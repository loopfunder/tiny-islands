#!/usr/bin/env node
// Runs from the trusted checkout. Only the fixed-name submission contains PR data.
import { statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { bounds, dock, HALF_TILE, INNER_EDGE, islandId, isIslandId, SHAPE_ARITY, SIDES, SIDE_VECTOR, SLOT_COUNT } from '../../src/geometry.js';
import { decodeUtf8, readLimitedFile, finish, safeText, summary } from './lib/common.mjs';
import { artError } from '../../src/art-format.js';
import { parseStrictJson } from './lib/strict-json.mjs';
import { shapeFingerprint } from './lib/fingerprint.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const MAX_BYTES = 32768;
export const MAX_SHAPES = 32;
const MAX_HEIGHT = 24;
const CELL_WIDTH = HALF_TILE * 2;
const CELL_COUNT = CELL_WIDTH ** 2;
const TEXT_KEYS = ['id', 'title', 'dock', 'land', 'primitives', 'art'];
const LIGHTS = new Set(['#ffb84d', '#fff1c9', '#ffd89a']);
const seeds = new Set(['i001', 'i002', 'i003']);

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = (value, low, high) => Number.isSafeInteger(value) && value >= low && value <= high;
const vector = (value, length, low, high) =>
  Array.isArray(value) && value.length === length && value.every(n => integer(n, low, high));
const cellIndex = (x, z) => (z + HALF_TILE) * CELL_WIDTH + x + HALF_TILE;
const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
const insideSeaRing = b =>
  b.x0 >= -2*INNER_EDGE && b.x1 <= 2*INNER_EDGE && b.z0 >= -2*INNER_EDGE && b.z1 <= 2*INNER_EDGE;

function objectError(value, keys, at) {
  if (!object(value)) return `${at} must be an object`;
  // At most MAX_BYTES keys can be parsed, and the first extra key stops this scan.
  for (const key of Object.keys(value)) if (!keys.includes(key)) return `${at}: unknown field; use only ${keys.join(', ')}`;
  return null;
}

function validSpec(spec) {
  return object(spec)
    && Object.keys(spec).length === 6
    && SIDES.includes(spec.dockSide)
    && integer(spec.maxHeight, 4, MAX_HEIGHT)
    && integer(spec.maxShapes, 4, MAX_SHAPES)
    && integer(spec.minLandCells, 4, 900)
    && integer(spec.minRelief, 1, spec.maxHeight-3)
    && integer(spec.minBeaconHeight, 3, spec.maxHeight-1);
}

function validateProp(part, at) {
  const bad = objectError(part, ['shape', 'size', 'position', 'color', 'rotation_y', 'emissive'], at);
  if (bad) return bad;
  if (typeof part.shape !== 'string' || !Object.hasOwn(SHAPE_ARITY, part.shape)) {
    return `${at}: shape must be box, prism, cylinder, cone or sphere`;
  }
  const arity = SHAPE_ARITY[part.shape];
  if (!vector(part.size, arity, 1, CELL_WIDTH)) return `${at}: size must have ${arity} whole numbers from 1 to ${CELL_WIDTH} for ${part.shape}`;
  if (!vector(part.position, 3, -HALF_TILE, MAX_HEIGHT) || part.position[1] < 1) {
    return `${at}: position must be [x,y,z] in whole metres with y between 1 and ${MAX_HEIGHT}`;
  }
  if (part.rotation_y !== undefined && ![0, 90, 180, 270].includes(part.rotation_y)) {
    return `${at}: rotation_y must be 0, 90, 180 or 270 degrees`;
  }
  if (typeof part.color !== 'string' || part.color.length !== 7 || !/^#[0-9a-f]{6}$/i.test(part.color)) {
    return `${at}: color must be a six-digit hex colour such as #d7a66d`;
  }
  if (part.emissive !== undefined) {
    if (typeof part.emissive !== 'string' || !LIGHTS.has(part.emissive.toLowerCase())) {
      return `${at}: emissive must be #ffb84d, #fff1c9 or #ffd89a`;
    }
    if (part.shape !== 'sphere' || part.size[0] !== 1) return `${at}: the beacon must be a radius-1 sphere`;
  }
  return null;
}

function supportAt(p, props, cells) {
  const [x, y, z] = p.part.position;
  if (cells[cellIndex(x-1, z-1)] === y && cells[cellIndex(x-1, z)] === y
      && cells[cellIndex(x, z-1)] === y && cells[cellIndex(x, z)] === y) return true;
  for (const { part, box } of props) {
    if (box.y1 !== y) continue;
    if (part.shape === 'box' && 2*x > box.x0 && 2*x < box.x1 && 2*z > box.z0 && 2*z < box.z1) return true;
    if (part.shape === 'cylinder') {
      const [cx, , cz] = part.position;
      if (Math.abs(x-cx) + Math.abs(z-cz) < part.size[0]) return true;
    }
  }
  return false;
}

function reachable(cells, start) {
  const seen = new Uint8Array(CELL_COUNT);
  const queue = [start];
  seen[start] = 1;
  // Land leaves a one-cell empty border, so no occupied cell has a neighbour
  // outside the array. Each nonzero cell can be queued at most once.
  for (let i = 0; i < queue.length && i < CELL_COUNT; i++) {
    const at = queue[i];
    for (const n of [at-1, at+1, at-CELL_WIDTH, at+CELL_WIDTH]) {
      if (cells[n] && !seen[n]) {
        seen[n] = 1;
        queue.push(n);
      }
    }
  }
  return queue.length;
}

export function checkIsland(input, { expectedId, spec, existing = [] } = {}) {
  const fail = message => ({ ok: false, errors: [message] });
  if (!validSpec(spec)) return fail('missing or invalid base item spec; ask the desk maintainer to check this slot');
  if (typeof input !== 'string' && !Buffer.isBuffer(input)) return fail('submission must be UTF-8 JSON data');
  if (input.length > MAX_BYTES || (typeof input === 'string' && Buffer.byteLength(input) > MAX_BYTES)) {
    return fail(`too large to verify: file exceeds ${MAX_BYTES} bytes`);
  }
  const decoded = decodeUtf8(Buffer.isBuffer(input) ? input : Buffer.from(input));
  if (decoded.reason) return fail(decoded.reason);
  let island;
  try {
    // MAX_BYTES limits all parser scans. The maximum nesting depth is four.
    island = parseStrictJson(decoded.text, { maxLength: MAX_BYTES, maxDepth: 4, integersOnly: true });
  } catch (error) {
    return fail(`invalid JSON: ${safeText(error.message)}`);
  }

  const bad = objectError(island, TEXT_KEYS, 'island');
  if (bad) return fail(bad);
  const { id, title, dock: side, land, primitives } = island;
  if (!isIslandId(id) || id !== expectedId) return fail(`id must match this slot: ${safeText(expectedId, 10)}`);
  if (typeof title !== 'string' || title.length < 1 || title.length > 60 || title.trim() !== title
      || !/^[A-Za-z0-9][A-Za-z0-9 '!-]*$/.test(title) || title.includes('  ')) {
    return fail('title must be 1–60 characters, start with an ASCII letter or digit and use only ASCII letters, digits, single spaces, apostrophes, hyphens or exclamation marks');
  }
  if (side !== spec.dockSide) return fail(`dock must be ${spec.dockSide} for ${id}`);
  if (!Array.isArray(land) || land.length < 1) return fail('land must be an array with at least one land box');
  if (!Array.isArray(primitives) || primitives.length < 1) return fail('primitives must be an array with at least the beacon');
  const shapes = land.length + primitives.length + 1;
  if (shapes > spec.maxShapes) return fail(`shape budget exceeded: ${shapes} including the dock, limit ${spec.maxShapes}`);

  const berth = bounds({ shape: 'box', ...dock(side) });
  const cells = new Uint8Array(CELL_COUNT);
  const ground = [];
  let landCells = 0;
  let landLow = MAX_HEIGHT;
  let landHigh = 0;
  for (const [index, piece] of land.entries()) {
    const at = `land ${index+1}`;
    const badPiece = objectError(piece, ['size', 'position'], at);
    if (badPiece) return fail(badPiece);
    if (!vector(piece.size, 3, 1, CELL_WIDTH)) return fail(`${at}: size must be [width,height,depth], whole numbers from 1 to ${CELL_WIDTH}`);
    if (!vector(piece.position, 2, -HALF_TILE, HALF_TILE)) return fail(`${at}: position must be [x,z] in whole metres from -16 to 16`);
    const [x, z] = piece.position;
    if (piece.size[0] % 2 || piece.size[2] % 2) return fail(`${at}: use even width and depth so land edges lie on whole metres`);
    const box = bounds({ shape: 'box', size: piece.size, position: [x, 0, z] });
    if (!insideSeaRing(box)) return fail(`${at}: keep all land inside ±15 m so the open sea ring stays clear`);
    if (overlap(box, berth)) return fail(`${at}: overlaps the dock keep-clear footprint; stop at the dock's landward face`);
    if (box.y1 > spec.maxHeight) return fail(`${at}: height limit is ${spec.maxHeight} m`);
    ground.push(box);
    // Each rectangle is at most 30×30, and successful claims total at most
    // 900 cells. Any attempted second claim immediately rejects the file.
    for (let u = box.x0/2; u < box.x1/2; u++) {
      for (let v = box.z0/2; v < box.z1/2; v++) {
        const cell = cellIndex(u, v);
        if (cells[cell]) return fail(`${at}: overlaps land at cell [${u},${v}]; split land into disjoint footprints`);
        cells[cell] = box.y1;
        landCells++;
      }
    }
    landLow = Math.min(landLow, box.y1);
    landHigh = Math.max(landHigh, box.y1);
  }

  const relief = landHigh - landLow;
  if (landCells < spec.minLandCells) return fail(`land area is ${landCells} m²; fill at least ${spec.minLandCells} one-metre cells`);
  if (relief < spec.minRelief) return fail(`land relief is ${relief} m; highest and lowest land must differ by at least ${spec.minRelief} m`);
  const [dx, dz] = SIDE_VECTOR[side];
  const inward = dx + dz === 1 ? 9 : -10;
  let start;
  for (let offset = -2; offset < 2; offset++) {
    start = cellIndex(dx ? inward : offset, dz ? inward : offset);
    if (cells[start] !== 2) return fail(`build the full 4 m berth against the ${side} dock at y=2 m; see the berth table in docs/FORMAT.md`);
  }
  if (reachable(cells, start) !== landCells) return fail('all land must be edge-connected to the dock; corner contact alone does not connect land');

  const landing = { ...berth };
  if (dx === 1) landing.x0 -= 2;
  if (dx === -1) landing.x1 += 2;
  if (dz === 1) landing.z0 -= 2;
  if (dz === -1) landing.z1 += 2;
  const props = [];
  let height = Math.max(landHigh, 2);
  let beacon = null;
  for (const [index, part] of primitives.entries()) {
    const at = `primitive ${index+1}`;
    const badPart = validateProp(part, at);
    if (badPart) return fail(badPart);
    const box = bounds(part);
    if (!insideSeaRing(box)) return fail(`${at}: keep its entire envelope inside ±15 m, out of the open sea ring`);
    if (overlap(box, berth)) return fail(`${at}: its envelope overlaps the dock keep-clear footprint`);
    if (overlap(box, landing)) return fail(`${at}: keep the 4×1 m berth landing clear`);
    if (box.y1 > spec.maxHeight) return fail(`${at}: height limit is ${spec.maxHeight} m`);
    for (const other of props) {
      if (box.y0 < other.box.y1 && box.y1 > other.box.y0 && overlap(box, other.box)) {
        return fail(`${at}: envelope overlaps primitive ${other.index+1}; envelopes may touch but cannot intersect`);
      }
    }
    for (let u = Math.floor(box.x0/2); u < Math.ceil(box.x1/2); u++) {
      for (let v = Math.floor(box.z0/2); v < Math.ceil(box.z1/2); v++) {
        if (cells[cellIndex(u, v)] > box.y0) return fail(`${at}: its envelope intersects land; raise it to the surface`);
      }
    }
    const prop = { part, box, index };
    if (part.emissive !== undefined) {
      if (beacon) return fail('add exactly one beacon: only one primitive can have emissive');
      beacon = prop;
    } else {
      height = Math.max(height, box.y1);
    }
    props.push(prop);
  }
  if (!beacon) return fail('add exactly one beacon: a radius-1 sphere with an allowed emissive colour');
  if (beacon.box.y0 + 1 < spec.minBeaconHeight) {
    return fail(`beacon center is at ${beacon.box.y0+1} m; put it at ${spec.minBeaconHeight} m or higher`);
  }
  if (height > beacon.box.y0) return fail('every other part must end at or below the bottom of the beacon so the light stays exposed');
  for (const prop of props) {
    if (!supportAt(prop, props, cells)) {
      return fail(`primitive ${prop.index+1}: no support under its bottom centre; place it on a flat part or four level land cells`);
    }
  }

  if(Object.hasOwn(island,'art')) {
    const problem=artError(island,spec.maxHeight);
    if(problem)return fail(problem);
  }

  // Registry input is trusted, but the lookup also has a fixed upper bound.
  if (!Array.isArray(existing) || existing.length > SLOT_COUNT) return fail('base registry is too large to verify');
  const fingerprint = shapeFingerprint(ground, props);
  const duplicate = existing.find(entry => entry.fingerprint === fingerprint);
  if (duplicate) return fail(`same geometry as islands/${safeText(duplicate.name, 20)}; build a different island`);

  return {
    ok: true, errors: [], island, fingerprint,
    stats: { shapes, landCells, relief, height: beacon.box.y1, beaconHeight: beacon.box.y0 + 1, dockSide: side },
  };
}

export function readBounded(file) {
  return readLimitedFile(file, MAX_BYTES);
}

function loadJson(file) {
  const decoded = decodeUtf8(readBounded(file));
  if (decoded.reason) throw new Error(decoded.reason);
  return parseStrictJson(decoded.text, { maxDepth: 6, maxLength: MAX_BYTES, integersOnly: true });
}

export function loadSpec(id) {
  if (!isIslandId(id)) throw new Error('invalid island id; expected i001 through i033');
  const path = `islands/${id}.json`;
  const item = seeds.has(id)
    ? loadJson(join(ROOT, 'desk', 'seeds.json'))[id]
    : loadJson(join(ROOT, 'desk', 'items', `${id}.json`));
  if (item?.item_id !== id || item?.slot_path !== path || !validSpec(item.spec)) throw new Error(`invalid base item spec for ${id}`);
  return item.spec;
}

function loadHistory(directory, skipId) {
  if (!statSync(directory).isDirectory()) throw new Error('base island registry is not a directory');
  const history = [];
  // Only allocated slot names can be opened, at most 33. Missing slots
  // are normal. A malformed existing island fails closed.
  for (let n = 1; n <= SLOT_COUNT; n++) {
    const id = islandId(n);
    if (id === skipId) continue;
    const name = `${id}.json`;
    let data;
    try {
      data = readBounded(join(directory, name));
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw new Error(`could not read existing ${name}: ${error.message}`);
    }
    const result = checkIsland(data, { expectedId: id, spec: loadSpec(id) });
    if (!result.ok) throw new Error(`existing ${name} is invalid: ${result.errors[0]}`);
    history.push({ name, fingerprint: result.fingerprint });
  }
  return history;
}

export function runIslandCheck({ input, itemId, directory, skipId }) {
  try {
    const spec = loadSpec(itemId);
    const result = checkIsland(input, { expectedId: itemId, spec });
    if (!result.ok) return result;
    const duplicate = loadHistory(directory, skipId).find(entry => entry.fingerprint === result.fingerprint);
    if (duplicate) return { ok: false, errors: [`same geometry as islands/${duplicate.name}; build a different island`] };
    return result;
  } catch (error) {
    return { ok: false, errors: [safeText(error.message)] };
  }
}

export function islandVerdict(itemId, result) {
  const stats = result.stats;
  const details = stats && `${stats.shapes} shapes, ${stats.landCells} m² land, ${stats.height} m high, beacon at ${stats.beaconHeight} m, ${stats.dockSide} dock`;
  if (details) summary(`### desk-check: island ${itemId} accepted\n\n${details}`);
  return {
    stage: 'island', accepted: result.ok, item_id: itemId, reason: result.errors[0],
    summary: details && `${itemId} (${details})`, stats,
  };
}

function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    gate: { type: 'string' }, out: { type: 'string' }, id: { type: 'string' }, existing: { type: 'string' },
  } });
  const out = values.out ? resolve(values.out) : null;
  let itemId = values.id;
  let file = positionals[0];
  let skipId;
  try {
    if (values.gate) {
      const gate = loadJson(values.gate);
      itemId = gate?.item_id;
      if (!isIslandId(itemId) || gate?.path !== `islands/${itemId}.json`) throw new Error('gate.json has an invalid island path or item id');
      // The gate has already verified the desk identity and removal.
      if (gate.kind === 'remove') {
        process.exitCode = finish(out, { stage: 'island', kind: 'remove', accepted: true, item_id: itemId, summary: `removal of ${gate.path} by the desk` });
        return;
      }
      if (gate.kind !== 'add' || gate.file !== 'submission.json' || !values.existing) {
        throw new Error('gate add requires submission.json and the base --existing island directory');
      }
      if (seeds.has(itemId)) throw new Error('starter slots are reserved; add an allocated island from i004 through i033');
      file = join(dirname(values.gate), 'submission.json');
    } else {
      if (!file || positionals.length !== 1) {
        console.log('usage: node tools/desk-check/island.mjs <island.json> [--id i004] [--existing islands]');
        process.exitCode = 2;
        return;
      }
      itemId ??= basename(file, '.json');
      if (resolve(file) === join(ROOT, 'islands', `${itemId}.json`)) skipId = itemId;
    }
    const result = runIslandCheck({ input: readBounded(file), itemId, directory: values.existing ?? join(ROOT, 'islands'), skipId });
    process.exitCode = finish(out, islandVerdict(itemId, result));
  } catch (error) {
    process.exitCode = finish(out, { stage: 'island', accepted: false, reason: safeText(error.message) });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
