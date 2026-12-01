#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { islandId } from '../../src/geometry.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const themes = [
  ['Saltwind Cove', 'Start with a low quay and a stone lantern.'],
  ['Puffin Point', 'Try a prominent headland and a small shelter.'],
  ['Juniper Key', 'Use two shades of green for a small grove.'],
  ['Oyster Reach', 'Try a long shore with the beacon at the inland end.'],
  ['Copper Shoal', 'Try a copper-coloured cap on a cream lantern base.'],
  ['Mackerel Bay', 'Try a wide low beach with a narrower ridge behind it.'],
  ['Little Bracken', 'Use warm stone and a compact dark roof.'],
  ['Tern Bank', 'Try a shallow terrace facing the landing.'],
  ['Chalk Steps', 'Build a stair-step coastline with pale buildings.'],
  ['Kelp Landing', 'Give your quay a green-roofed shelter upshore.'],
  ['Bellweather Bluff', 'Try a compact bell house on a high bluff.'],
  ['Foxglove Head', 'Give the island a deliberate profile with three land heights.'],
  ['Gannet Watch', 'Try a pair of side terraces around the lookout.'],
  ['Slate Narrows', 'Try a long ridge with a contrasting low side.'],
  ['Northglass Bay', 'Use a pale roof and dark seawall-inspired accents.'],
  ['Saffron Ledge', 'Build a terraced shore and a warm orange beacon base.'],
  ['Old Tide Mill', 'Use a roofed workshop to suggest a former mill.'],
  ['Cairn Sound', 'Use a low group of stone markers beneath a single light.'],
  ['Heron Hollow', 'Leave space between a small sheltered cove and a high ridge.'],
  ['Tamarisk Ridge', 'Try a ridge with buildings and a few sculptural trees.'],
  ['Breakwater Reach', 'Arrange stepped headlands around a distinctly high light.'],
  ['Rainshadow Key', 'Try broad low terrain meeting steep terraces on one side.'],
  ['Meridian Head', 'Try a tall lighthouse with bands of contrasting colour.'],
  ['Redcap Bluff', 'Set a distinctive red roof below the main beacon.'],
  ['Pearl Passage', 'Spread small pale buildings over two terraces.'],
  ['Outer Sound', 'Build a prominent cliff seen from the ferry crossing.'],
  ['Crescent Harbour', 'Leave a notch in the land to suggest a sheltered inner bay.'],
  ['Stormglass Point', 'Use dark stone and a brilliant signal light.'],
  ['Blackthorn Ridge', 'Try an offset ridge and a compact cluster of roofs below it.'],
  ['Far Lantern', 'Build a silhouette that reads clearly at the edge of the map.'],
];

// Six columns, numbered west to east. Sixteen adjacent pairs face each
// other. The last island faces open sea at the southern edge of the map.
const dockSides = [
  'east', 'west', 'south', 'south', 'east', 'west',
  'east', 'west', 'north', 'north', 'east', 'west',
  'south', 'east', 'west', 'east', 'west', 'south',
  'north', 'east', 'west', 'east', 'west', 'north',
  'south', 'south', 'east', 'west', 'east', 'west',
  'north', 'north', 'south',
];
const tiers = [
  { points: 10, label: 'Warm-up', maxHeight: 9, maxShapes: 12, minLandCells: 84, minRelief: 1, minBeaconHeight: 5 },
  { points: 20, label: 'Intermediate', maxHeight: 15, maxShapes: 22, minLandCells: 152, minRelief: 3, minBeaconHeight: 10 },
  { points: 30, label: 'Advanced', maxHeight: 24, maxShapes: 32, minLandCells: 240, minRelief: 5, minBeaconHeight: 15 },
];

export function makeItems() {
  return themes.map(([title, idea], index) => {
    const number = index + 4;
    const id = islandId(number);
    const { points, label, ...limits } = tiers[Math.floor(index / 10)];
    const spec = { dockSide: dockSides[number-1], ...limits };
    const slot = `islands/${id}.json`;
    return {
      item_id: id, title, points, slot_path: slot, check_kind: 'auto', depends_on: [], spec,
      brief: `${label}. Build one island with a ${spec.dockSide} dock. ${idea} The theme is inspiration. Write only ${slot}, using docs/FORMAT.md for the full format and dock landing coordinates. The dock is generated from your dock value and counts toward the shape budget. Run node tools/desk-check/local.mjs ${slot} before submitting.`,
      acceptance: `Must pass the island check. Provide a full 4 m berth at y=2 for the ${spec.dockSide} dock, at least ${spec.minLandCells} m² of connected land, and at least ${spec.minRelief} m of land relief. Stay at or below ${spec.maxHeight} m and use at most ${spec.maxShapes} shapes including the dock. Put the single supported and exposed beacon's centre at or above ${spec.minBeaconHeight} m. Geometry must be distinct from existing islands.`,
    };
  });
}

export function makeSeeds() {
  return Object.fromEntries(dockSides.slice(0, 3).map((dockSide, i) => {
    const item_id = islandId(i+1);
    return [item_id, {
      item_id, slot_path: `islands/${item_id}.json`, author: 'loopfunder',
      spec: { dockSide, maxHeight: 18, maxShapes: 24, minLandCells: 120, minRelief: 2, minBeaconHeight: 8 },
    }];
  }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = join(root, 'desk', 'items');
  mkdirSync(dir, { recursive: true });
  for (const item of makeItems()) writeFileSync(join(dir, `${item.item_id}.json`), `${JSON.stringify(item, null, 2)}\n`);
  writeFileSync(join(root, 'desk', 'seeds.json'), `${JSON.stringify(makeSeeds(), null, 2)}\n`);
}
