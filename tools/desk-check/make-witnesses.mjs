#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { islandId } from '../../src/geometry.js';
import { checkIsland, loadSpec, ROOT } from './island.mjs';

// Prepare an east-facing design, then turn it onto the work item's berth.
export function orientEast(island, side) {
  const turns = ['east', 'north', 'west', 'south'].indexOf(side);
  function turn(x, z) {
    return [[x,z], [z,-x], [-x,-z], [-z,x]][turns];
  }
  return {
    ...island, dock: side,
    land: island.land.map(({ size: [w,h,d], position }) => ({
      size: turns % 2 ? [d,h,w] : [w,h,d], position: turn(...position),
    })),
    primitives: island.primitives.map(part => {
      const [x,y,z] = part.position;
      const [a,b] = turn(x,z);
      const turned = { ...part, position:[a,y,b] };
      if (part.shape === 'box' || part.shape === 'prism') turned.rotation_y = ((part.rotation_y ?? 0) + 90*turns) % 360;
      return turned;
    }),
  };
}

export function generateWitness(number, spec) {
  const n = number - 4;
  const tier = Math.floor(n/10);
  const crest = [3,5,7][tier] + n % 2;
  const terrace = [3,4,5][tier];
  const pierDepth = 8 + 2*(n % 5);
  const crestDepth = 16 + 2*Math.floor(n/5) % 12;
  const lightBottom = Math.max(crest + 2, spec.minBeaconHeight - 1);
  const pedestal = lightBottom - crest;
  const land = [
    { size:[6,2,pierDepth], position:[7,0] },
    { size:[6,terrace,14], position:[1,0] },
    { size:[8,crest,crestDepth], position:[-6,0] },
  ];
  const primitives = [
    { shape:'cylinder', size:[1,2,pedestal], position:[-6,crest,0], color:'#e8d8bc' },
    { shape:'sphere', size:[1], position:[-6,lightBottom,0], color:'#fff1c9', emissive:'#ffb84d' },
  ];
  if (tier >= 1) {
    primitives.push({shape:'box', size:[3,2,3], position:[0,terrace,-3], color:'#e1b698'});
    primitives.push({shape:'prism',size:[3,2,3], position:[0,terrace+2,-3], color:'#426c63'});
  }
  if (tier === 2) {
    land.push({ size:[6,3,4], position:[1,9] });
    primitives.push({shape:'box',size:[3,2,3],position:[1,terrace,3],color:'#f3e1ba'});
    primitives.push({shape:'prism',size:[3,2,3],position:[1,terrace+2,3],color:'#a25442',rotation_y:90});
  }
  return orientEast({ id:islandId(number), title:`Harbour Study ${number}`, land, primitives }, spec.dockSide);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = join(ROOT, 'witnesses');
  mkdirSync(dir, { recursive: true });
  for (let number = 4; number <= 33; number++) {
    const id = islandId(number);
    const spec = loadSpec(id);
    const text = `${JSON.stringify(generateWitness(number, spec), null, 2)}\n`;
    const result = checkIsland(text, { expectedId:id, spec });
    if (!result.ok) throw new Error(`${id}: ${result.errors[0]}`);
    writeFileSync(join(dir, `${id}.json`), text);
  }
}
