import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isIslandId } from '../../src/geometry.js';

export function berthBrief(item) {
  const spec = item.spec ?? {}, detail = item.detail ?? {};
  return {
    id:item.item_id, title:item.title, brief:item.brief, acceptance:item.acceptance,
    dock:spec.dockSide, minLand:spec.minLandCells, minBeacon:spec.minBeaconHeight,
    ...(typeof detail.summary === 'string' ? {summary:detail.summary} : {}),
    ...(typeof detail.tier === 'string' ? {tier:detail.tier} : {}),
    ...(Number.isFinite(detail.effort?.minutes) ? {minutes:detail.effort.minutes} : {})
  };
}
export function readBerths(root) {
  const dir=join(root,'desk/items');
  return readdirSync(dir).sort().filter(name=>name.endsWith('.json') && isIslandId(name.slice(0,-5)))
    .map(name => berthBrief(JSON.parse(readFileSync(join(dir,name),'utf8'))));
}
