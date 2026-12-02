import { startLiveAtlas } from './atlas-world.js';
import { artError } from './art-format.js';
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
  return { ...entry, ...(data.art && !artError(data) ? {art:data.art} : {}), dock: data.dock, land: data.land, primitives: data.primitives, beacon, height, area,
    shapes: data.land.length + data.primitives.length + 1, center: islandCenter(entry.id) };
}

let lastIndexText, lastData, geometryReadAt = 0;
async function loadIslands(signal, force = false) {
  const response = await fetch(new URL('../islands/index.json', import.meta.url), {signal,cache:'no-cache'});
  if (!response.ok) throw new Error('Island directory is unavailable.');
  const raw = await response.text();
  if (!force && raw === lastIndexText && lastData && !lastData.missing && Date.now()-geometryReadAt < 60000) return lastData;
  const index = JSON.parse(raw);
  if (!Array.isArray(index?.islands)) throw new Error('Island directory is invalid.');
  const entries = registryEntries(index);
  const results = await Promise.allSettled(entries.map(async e => {
    const response = await fetch(new URL(`../${e.file}`, import.meta.url), {signal,cache:'no-cache'});
    if (!response.ok) return null;
    return safeIsland(e, await response.json());
  }));
  const islands = results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []);
  if (signal?.aborted) throw signal.reason;
  const available = new Map(islands.map(i=>[i.id,i]));
  for (const entry of entries) {
    const previous = lastData?.islands.find(i=>i.id===entry.id && i.title===entry.title && i.author===entry.author);
    if (!available.has(entry.id) && previous) available.set(entry.id,previous);
  }
  lastIndexText = raw; geometryReadAt = Date.now();
  return lastData = { islands:[...available.values()], listed:entries.map(e=>e.id), berths:index.berths ?? [],
    missing:entries.length-islands.length };

}

function islandSeal(island) {
  const namespace = 'http://www.w3.org/2000/svg';
  const seal = document.createElementNS(namespace, 'svg');
  seal.setAttribute('class', 'island-seal');
  seal.setAttribute('viewBox', '-22 -22 44 44');
  seal.setAttribute('aria-hidden', 'true');
  function draw(tag, attributes) {
    const shape = document.createElementNS(namespace, tag);
    for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, value);
    seal.append(shape);
  }
  draw('circle', {r: 20, fill: '#315957', stroke: '#a9ba9c', 'stroke-width': .55});
  draw('circle', {r: 17.8, fill: 'none', stroke: '#779a8e', 'stroke-width': .3});
  for (const {size: [width, height, depth], position: [east, south]} of island.land) {
    draw('rect', {x: east-width/2, y: south-depth/2, width, height: depth, fill: ['#d9c89c', '#b7bd8b', '#90aa7d', '#729274'][Math.min(3,height-1)]});
  }
  const [east,,south] = island.beacon.position;
  draw('circle', {cx: east, cy: south, r: 2, fill: '#ffcb78', stroke: '#724c30', 'stroke-width': .8});
  return seal;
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
  link.append(labels, islandSeal(island));
  label(link, 'entry-name', island.title);
  label(link, 'entry-by', authorLine(island.author));
  const stats = document.createElement('dl');
  stats.className = 'stats';
  fillStats(stats, island);
  link.append(stats);
  const item = document.createElement('li');
  item.className = 'record';
  const foot = document.createElement('div');
  foot.className = 'record-foot';
  const source = document.createElement('a');
  source.href = `./${island.file}`;
  source.textContent = 'Source file';
  source.setAttribute('aria-label', `${island.title} source file`);
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'copy';
  copy.textContent = 'Copy link';
  copy.setAttribute('aria-label', `Copy link to ${island.title}`);
  copy.onclick = () => copyPort(island, copy);
  foot.append(source, copy);
  item.append(link, foot);
  list.append(item);
  return link;
}

function fillStats(parent, island) {
  parent.replaceChildren();
  for (const [name, value] of [['Land', `${island.area} m²`], ['Height', `${island.height} m`], ['Shapes', island.shapes]]) {
    const group = document.createElement('div');
    const term = document.createElement('dt');
    const number = document.createElement('dd');
    term.textContent = name;
    number.textContent = value;
    group.append(term, number);
    parent.append(group);
  }
}

async function copyPort(island, button) {
  const url = new URL(`#${island.id}`, location.href);
  try {
    await navigator.clipboard.writeText(url.href);
    button.textContent = 'Copied';
    $('share-status').textContent = `Copied the link to ${island.title}.`;
    setTimeout(() => { button.textContent = 'Copy link'; }, 1800);
  } catch {
    window.prompt(`Copy this link to ${island.title}`, url.href);
  }
}

function state(title, text) {
  const panel = $('map-state');
  panel.firstElementChild.textContent = title;
  panel.lastElementChild.textContent = text;
  $('port-title').textContent = title;
  $('port-by').textContent = text;
  $('map-hint').textContent = 'The chart controls are idle.';
  for (const button of document.querySelectorAll('.controls button')) button.disabled = true;
}

function note(text) {
  $('load-note').textContent = text;
  $('load-note').hidden = false;
}

const coverTemplate = document.querySelector('.cover').cloneNode(true);
let endScene = () => {};
function showIslands(data, initial = false) {
  endScene();
  const lifetime = new AbortController();
  const listeners = {signal:lifetime.signal};
  let scene;
  endScene = () => {
    lifetime.abort();
    scene?.dispose();
    document.body.classList.remove('on-shore');
    $('shore-controls').hidden = true;
    list.replaceChildren();
    for (const id of ['world','chart']) {
      const old=$(id), fresh=old.cloneNode(false);
      old.replaceWith(fresh);
    }
    document.querySelector('.cover').replaceWith(coverTemplate.cloneNode(true));
  };
  $('world').hidden = false; $('chart').hidden = true;
  $('load-note').hidden = true; $('map-state').hidden = false;
  $('set-sail').textContent = 'Visit an island →';
  $('set-sail').disabled = $('next-port').disabled = $('port-copy').disabled = true;
  $('walk-port').hidden = true;
  $('port-stats').replaceChildren();
  for (const btn of document.querySelectorAll('.controls button')) btn.disabled = false;
  if (!data) {
    $('world-description').textContent = 'The island directory could not load.';
    $('chart-totals').textContent = 'Chart unavailable';
    state('Chart unavailable','Waiting for the published island directory.');
    note('The island records are temporarily unavailable.');
    return;
  }
  const { islands, missing } = data;
  const routes = ferryRoutes(islands);
  const entries = new Map(islands.map(i => [i.id, { island: i, link: addEntry(i) }]));
  $('island-count').textContent = `${islands.length} ${islands.length === 1 ? 'island' : 'islands'}`;
  if (missing) note(`${missing} ${missing === 1 ? 'island could' : 'islands could'} not be displayed.`);
  const connected = routes.filter(route => route.connected).length;
  $('chart-totals').textContent = `${$('island-count').textContent} / ${connected} ferry ${connected === 1 ? 'route' : 'routes'}`;
  if (!islands.length) {
    if (missing) $('chart-totals').textContent = 'Chart unavailable';
    const title = missing ? 'Islands unavailable' : 'Uncharted waters';
    const message = missing ? 'The island files could not be read. Try refreshing.' : 'No islands yet. Add the first shore with your own agent.';
    state(title, message);
    $('world-description').textContent = message;
    if (!missing) note(message);
    return;
  }
  $('map-state').hidden = true;

  const stage = $('stage');
  let viewer;
  try {
    viewer = map3D($('world'), stage, islands, routes);
  } catch {
    $('world').hidden = true;
    $('chart').hidden = false;
    viewer = map2D($('chart'), stage, islands, routes);
  }

  scene = viewer;
  let port;
  function visit(island) {
    location.hash = island.id;
    $('island-map').focus({preventScroll:true});
    $('island-map').scrollIntoView({block:'start'});
  }
  const featured=entries.get('i004')?.island;
  if(featured && featured.title==='Saltwind Cove' && viewer.walk){
    const cover=document.querySelector('.cover');
    const image=cover.querySelector('img');
    image.src='./src/art/saltwind-harbour.jpg';
    image.alt='Saltwind Cove as built: the rowing tender, keeper’s cottage and hourglass harbour light.';
    const plate=document.createElement('a');plate.href='#walk-i004';plate.setAttribute('aria-label','Walk Saltwind Cove');
    image.replaceWith(plate);plate.append(image);
    cover.querySelector('figcaption').lastChild.textContent=' Saltwind Cove, from the harbour';
    $('set-sail').textContent='Walk Saltwind Cove →';
    $('set-sail').onclick=()=>{location.hash='walk-i004';};
  }else $('set-sail').onclick = () => visit(port);
  $('port-copy').onclick = () => copyPort(port, $('port-copy'));
  $('next-port').onclick = () => visit(islands[(islands.indexOf(port) + 1) % islands.length]);
  for (const id of ['set-sail', 'port-copy', 'next-port']) $(id).disabled = false;
  $('next-port').hidden = islands.length === 1;
  $('walk-port').hidden = !viewer.walk;
  $('walk-port').onclick=()=>{location.hash='walk-'+port.id;};
  function leaveShore(){location.hash=port.id;requestAnimationFrame(()=>$('walk-port').focus({preventScroll:true}));}
  $('leave-shore').onclick=leaveShore;
  window.addEventListener('keydown',e=>{if(e.key==='Escape' && viewer.walk?.active)leaveShore();},listeners);

  function applyHash() {
    const route = location.hash.slice(1);
    const onFoot = route.startsWith('walk-');
    const id = onFoot ? route.slice(5) : route;
    const entry = isIslandId(id) ? entries.get(id) : undefined;
    for (const { link } of entries.values()) link.removeAttribute('aria-current');
    viewer.walk?.stop();
    const walking=Boolean(onFoot && entry && viewer.walk);
    document.body.classList.toggle('on-shore', walking);
    $('shore-controls').hidden=!walking;
    viewer.focus(entry?.island);
    if(walking){
      $('shore-title').textContent=entry.island.title;
      $('shore-author').textContent=authorLine(entry.island.author);
      viewer.walk.start(entry.island);
      $('leave-shore').focus({preventScroll:true});
    }
    port = entry?.island ?? islands[0];
    $('port-id').textContent = `${entry ? 'Selected' : 'First port'} / ${port.id} · ${port.dock} dock`;
    $('port-title').textContent = port.title;
    $('port-by').textContent = authorLine(port.author);
    fillStats($('port-stats'), port);
    document.title = entry ? `${port.title} · Tiny Islands` : 'Tiny Islands — A living archipelago';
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
    $(id).addEventListener('click', () => viewer[method](direction), listeners);
  }
  $('overview').addEventListener('click', () => {
    if (location.hash) history.pushState(null, '', location.pathname + location.search);
    applyHash();
  },listeners);
  window.addEventListener('hashchange', applyHash, listeners);
  applyHash();
  if (initial && entries.has(location.hash.slice(1))) $('island-map').scrollIntoView({block:'start'});
}

startLiveAtlas({loadIslands, showIslands});
