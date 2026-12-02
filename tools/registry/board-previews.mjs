// The board uses slot-ID diagrams for briefs and bare IDs for built islands.
// Keep each slot’s generated filename in sync with the published island register.
import { mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { renderIsland } from './island-render.mjs';
import { COLUMNS, dock, isIslandId, SIDE_VECTOR } from '../../src/geometry.js';

const escapeText = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const rect = (x, z, width, depth, attributes) =>
  `<rect x="${x-width/2}" y="${z-depth/2}" width="${width}" height="${depth}" ${attributes}/>`;

function islandSurvey(island, bytes) {
  // The owner-authored Saltwind harbour photo depicts this one archived design.
  const saltwind = island.id === 'i004' && createHash('sha256').update(bytes).digest('hex') ===
    'f6680e597f1ddd05360847cb739a4675126fc0f48f29652d76420e017a77d60d';
  const image = saltwind
    ? 'data:image/jpeg;base64,' + readFileSync(new URL('../art/saltwind-plate.jpg', import.meta.url)).toString('base64')
    : 'data:image/png;base64,' + renderIsland(island);
  return {image, detail: 'Island survey'};
}

function plotSurvey(spec) {
  // An unbuilt commission has a fixed berth and boundary, but no coastline.
  const [dx,dz] = SIDE_VECTOR[spec.dockSide];
  const approach = `<path d="M ${dx*20} ${dz*20} L ${dx*10} ${dz*10}" fill="none" stroke="#ecc16f" stroke-width=".65" stroke-dasharray="1.2 .9"/>`;
  const land = `<g fill="#e4f0dc" text-anchor="middle" font-family="system-ui,sans-serif">
<text y="-1.4" font-size="3.7">Land ≥</text>
<text y="3.8" font-size="4.6" font-weight="700">${spec.minLandCells} m²</text></g>`;
  return {map: approach + land, detail: 'Plot brief', note: 'Beacon ≥ ' + spec.minBeaconHeight + ' m'};
}

function chart(id, title, side, {map, image, detail, note}) {
  const index = Number(id.slice(1)) - 1;
  const coordinate = String.fromCharCode(65 + index % COLUMNS) + (Math.floor(index / COLUMNS) + 1);
  const {position:[x,,z], size:[w,,d]} = dock(side);
  const dockMark = rect(x, z, w, d, 'fill="#be8c57" stroke="#f1d49b" stroke-width=".35"');
  const diagram = image
    ? `<image x="4" y="3" width="152" height="92" href="${image}"/>`
    : `<g transform="translate(80 50) scale(2.3)">
<rect x="-16" y="-16" width="32" height="32" fill="none" stroke="#82b9b6" stroke-width=".35" stroke-dasharray="1.6 1.2"/>
${map}${dockMark}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120" viewBox="0 0 160 120" role="img" aria-labelledby="title">
<title id="title">${escapeText(title)} · ${coordinate} · ${detail} · ${side} berth</title>
<defs><pattern id="water" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M1 6q2-2 4 0t4 0" fill="none" stroke="#437980" stroke-width=".65"/></pattern></defs>
<rect width="160" height="120" fill="#204e57"/><rect width="160" height="96" fill="url(#water)"/>
${diagram}
<g fill="#f6e6bc" font-family="system-ui,sans-serif">
<text x="6" y="15" font-size="12" font-weight="700">${coordinate}</text>
<text x="154" y="15" font-size="10" text-anchor="end">${image ? '' : 'N ↑'}</text>
<rect y="96" width="160" height="24" fill="#14323b"/>
<text x="7" y="111.5" font-size="11">${note || detail}</text>
<text x="153" y="111.5" font-size="10" text-anchor="end">${side.toUpperCase()}</text></g>
</svg>\n`;
}

export function writeBoardPreviews(root, index) {
  const out = join(root, 'thumbs');
  mkdirSync(out, {recursive:true});
  const present = new Set();
  function write(name, svg) {
    const filename = name + '.svg';
    present.add(filename);
    writeFileSync(join(out, filename), svg);
  }
  const installed = new Set();
  for (const {id, file} of index.islands) {
    const bytes = readFileSync(join(root, file));
    const island = JSON.parse(bytes);
    write(id, chart(id, island.title, island.dock, islandSurvey(island, bytes)));
    installed.add(id);
  }
  const briefs = join(root, 'desk/items');
  for (const name of readdirSync(briefs)) {
    const id = name.replace(/\.json$/, '');
    if (!isIslandId(id) || name !== id + '.json' || installed.has(id)) continue;
    const {title, spec} = JSON.parse(readFileSync(join(briefs, name), 'utf8'));
    const svg = chart(id, title, spec.dockSide, plotSurvey(spec));
    write('slot-' + id, svg);
  }
  for (const entry of readdirSync(out, {withFileTypes:true})) {
    if (!entry.isFile() || present.has(entry.name)) continue;
    const match = /^(?:slot-)?(i[0-9]{3})\.svg$/.exec(entry.name);
    if (match && isIslandId(match[1])) unlinkSync(join(out, entry.name));
  }
}
