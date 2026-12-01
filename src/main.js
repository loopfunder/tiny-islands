import { authorLine, bounds, ferryRoutes, islandCenter, isIslandId, registryEntries, SHAPE_ARITY, SIDES } from './geometry.js';
import { map2D, map3D } from './viewer.js';

const $ = id => document.getElementById(id);
const list = $('island-list');
const hex = value => typeof value === 'string' && value.length === 7 && /^#[0-9a-f]{6}$/i.test(value);
const controls = {
  'rotate-left': ['rotate', -1], 'rotate-right': ['rotate', 1],
  'zoom-in': ['zoom', 1], 'zoom-out': ['zoom', -1],
};

function safeIsland(entry, data) {
  if (data?.id !== entry.id || !SIDES.includes(data.dock)
      || !Array.isArray(data.land) || !Array.isArray(data.primitives)
      || data.land.length + data.primitives.length >= 32) return null;

  const numbers = (value, n) => Array.isArray(value) && value.length === n
    && value.every(x => Number.isInteger(x) && Math.abs(x) <= 32);
  if (!data.land.length || !data.land.every(piece => numbers(piece?.position, 2) && numbers(piece?.size, 3) && piece.size.every(x => x > 0))) return null;
  if (!data.primitives.length || !data.primitives.every(p => p && Object.hasOwn(SHAPE_ARITY, p.shape) && numbers(p.size, SHAPE_ARITY[p.shape])
    && p.size.every(x => x > 0) && numbers(p.position, 3) && (p.emissive === undefined || hex(p.emissive))
    && hex(p.color) && [undefined, 0, 90, 180, 270].includes(p.rotation_y))) return null;

  const beacon = data.primitives.find(p => hex(p.emissive));
  if (!beacon) return null;
  const height = bounds(beacon).y1;
  const area = data.land.reduce((total, { size: [w,,d] }) => total + w*d, 0);
  return { ...entry, dock: data.dock, land: data.land, primitives: data.primitives, beacon, height, area,
    shapes: data.land.length + data.primitives.length + 1, center: islandCenter(entry.id) };
}

async function loadIslands() {
  const response = await fetch(new URL('../islands/index.json', import.meta.url));
  if (!response.ok) throw new Error('Island directory is unavailable.');
  const entries = registryEntries(await response.json());
  const results = await Promise.allSettled(entries.map(async e => {
    const response = await fetch(new URL(`../${e.file}`, import.meta.url));
    if (!response.ok) return null;
    return safeIsland(e, await response.json());
  }));
  const islands = results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []);
  return { islands, missing: entries.length - islands.length };
}

function addEntry(island) {
  const link = document.createElement('a');
  link.className = 'entry';
  link.href = `#${island.id}`;
  link.addEventListener('click', event => {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const map = $('island-map');
    map.focus({preventScroll:true});
    map.scrollIntoView({block:'start'});
  });
  const labels = document.createElement('div');
  labels.className = 'entry-top entry-id';
  function label(parent, className, value) {
    const element = document.createElement('span');
    element.className = className;
    element.textContent = value;
    parent.append(element);
  }
  label(labels, '', island.id);
  label(labels, '', `${island.dock} dock`);
  link.append(labels);
  label(link, 'entry-name', island.title);
  label(link, 'entry-by', authorLine(island.author));
  label(link, 'entry-stats', `${island.area} m² land · ${island.height} m high · ${island.shapes} shapes`);
  const item = document.createElement('li');
  item.append(link);
  list.append(item);
  return link;
}

function note(text) {
  $('load-note').textContent = text;
  $('load-note').hidden = false;
}

async function start() {
  let data;
  try {
    data = await loadIslands();
  } catch {
    $('world-description').textContent = 'The island directory could not load.';
    note('If you are previewing locally, run npm run registry -- --local and open the site through a static server.');
    for (const button of document.querySelectorAll('.controls button')) button.disabled = true;
    return;
  }
  const { islands, missing } = data;
  const routes = ferryRoutes(islands);
  const entries = new Map(islands.map(i => [i.id, { island: i, link: addEntry(i) }]));
  $('island-count').textContent = `${islands.length} ${islands.length === 1 ? 'island' : 'islands'}`;
  if (missing) note(`${missing} ${missing === 1 ? 'island could' : 'islands could'} not be displayed.`);
  if (!islands.length && !missing) note('The directory has no islands yet.');

  const stage = $('stage');
  let viewer;
  try {
    viewer = map3D($('world'), stage, islands, routes);
  } catch {
    $('world').hidden = true;
    $('chart').hidden = false;
    viewer = map2D($('chart'), stage, islands, routes);
  }

  function applyHash() {
    const id = location.hash.slice(1);
    const entry = isIslandId(id) ? entries.get(id) : undefined;
    for (const { link } of entries.values()) link.removeAttribute('aria-current');
    viewer.focus(entry?.island);
    $('map-caption').textContent = entry ? entry.island.title : 'Archipelago';
    if (entry) {
      const { island, link } = entry;
      link.setAttribute('aria-current', 'location');
      const route = routes.find(r => r.connected && r.ids.includes(id));
      const ferry = route ? ` Ferry to ${entries.get(route.ids.find(other => other !== id)).island.title}.` : ' No dock connection yet.';
      $('world-description').textContent = `${island.title}, ${island.area} square metres of land, ${island.height} metres tall. ${authorLine(island.author)}. ${island.dock} dock.${ferry}`;
    } else {
      const count = routes.filter(r => r.connected).length;
      const routeNames = routes.filter(r => r.connected)
        .map(r => r.ids.map(connectedId => entries.get(connectedId).island.title).join(' to '));
      const unavailable = isIslandId(id) ? `${id.toUpperCase()} is unavailable. ` : '';
      $('world-description').textContent = `${unavailable}${islands.length} ${islands.length === 1 ? 'island' : 'islands'} · ${count} ${count === 1 ? 'ferry connection' : 'ferry connections'}${count ? ` from ${routeNames.join(', ')}` : ''}.`;
    }
  }

  for (const [id, [method, direction]] of Object.entries(controls)) {
    $(id).addEventListener('click', () => viewer[method](direction));
  }
  $('overview').addEventListener('click', () => {
    if (location.hash) history.pushState(null, '', location.pathname + location.search);
    applyHash();
  });
  window.addEventListener('hashchange', applyHash);
  applyHash();
}

start();
