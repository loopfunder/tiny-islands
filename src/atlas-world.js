import { isIslandId, islandId, islandCenter, SLOT_COUNT } from './geometry.js';
import { LiveAtlas, claimUrl, desk, poll, readDesk, relative, stateLabel } from './atlas-live.js';
import { playback } from './atlas-replay.js';
import { presence } from './atlas-presence.js';
import { boardSummary, builtIslands, countLine } from './atlas-count.js';

const el = id => document.getElementById(id);
const make = (tag, text) => { const node=document.createElement(tag); node.textContent=text; return node; };
const ids = Array.from({length:SLOT_COUNT},(_,i)=>islandId(i+1));
const coordinate = id => { const n=Number(id.slice(1))-1; return String.fromCharCode(65+n%6)+(Math.floor(n/6)+1); };
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

export function startLiveAtlas({loadIslands,showIslands}) {
  const world = new LiveAtlas(), briefs = new Map();
  let data, sceneSignature, sceneIslands=[], gridSignature, stripSignature, detailSignature, selected, frame, player, peers;
  let replaying=false, connected=false, viewers=[], visitorsWanted=!reduced.matches, board=null;

  function current() { return data ? builtIslands(world.islands(), new Set(briefs.keys()), board) : []; }
  function count() { el('atlas-count').textContent = data ? countLine(current(), new Set(briefs.keys()), board) : ''; }
  async function readBoard() {
    try { const next=boardSummary(await readDesk(desk('board'),AbortSignal.timeout(8000))); if (next) board=next; }
    catch { /* Keep the last board, or none: the line then states published islands only. */ }
    reconcile();
  }
  function rowFor(id) {
    const island = current().find(i=>i.id===id);
    if (island) return {state:'built',island};
    if (world.marker(id)) return world.marker(id);
    if (!world.removed.has(id) && data?.listed.includes(id) && !board?.ids.has(id)) return {state:'unavailable'};
    return briefs.has(id) ? {state:'open'} : {state:'unlisted'};
  }
  const states = {open:'Open',built:'Built',unavailable:'Awaiting island file',unlisted:'',accepted:'Awaiting publication',claimed:'Claimed',submitted:'Checking',checked:'In review',agreeing:'Agreeing',historical:'Awaiting publication',empty:''};
  function imagePath(id,state) {
    if (!data) return;
    if (state==='built' && data.listed.includes(id)) return './thumbs/'+id+'.svg';
    if (!data.listed.includes(id) && briefs.has(id) && !['built','empty','historical','unlisted'].includes(state)) return './thumbs/slot-'+id+'.svg';
  }
  function select(id,focus=false) {
    if (!isIslandId(id) || replaying) return;
    selected=id;
    const point=islandCenter(id);
    peers?.move({x:point.x,y:point.z,slot:id});
    paint();
    if (focus) el('berth-title').focus();
  }
  function detail() {
    const panel=el('berth-detail');
    panel.hidden=!selected || replaying;
    if (panel.hidden) return;
    const row=rowFor(selected), b=briefs.get(selected), photo=imagePath(selected,row.state);
    const sig=JSON.stringify([selected,row,b,photo]);
    if (sig===detailSignature) return;
    detailSignature=sig;
    const body=el('berth-content'); body.replaceChildren();
    el('berth-title').textContent=coordinate(selected)+' · '+(row.island?.title ?? b?.title ?? selected);
    if (photo) { const img=document.createElement('img'); img.onerror=()=>img.remove(); img.src=photo; img.alt=(row.island?'Built island at ':'Berth survey for ')+coordinate(selected); body.append(img); }
    if (row.island) {
      body.append(make('p','Built by '+row.island.author));
      const a=make('a','Visit this island'); a.href='#'+selected;
      a.onclick=()=>el('island-map').scrollIntoView({block:'start'});
      body.append(a); return;
    }
    if (b) {
      const facts = [b.dock && b.dock+' dock', Number.isFinite(b.minLand) && 'at least '+b.minLand+' m² of land',
        Number.isFinite(b.minBeacon) && 'beacon at least '+b.minBeacon+' m', b.tier, Number.isFinite(b.minutes) && b.minutes+' min'];
      body.append(make('p',facts.filter(Boolean).join(' · ')));
      if (b.summary) body.append(make('p',b.summary));
    }
    if (row.state==='open' && b) {
      body.append(make('p','Reserve this berth on the desk, then give the instructions to your agent.'));
      const a=make('a','Claim this spot ↗'); a.href=claimUrl(selected); body.append(a);
    } else body.append(make('p',states[row.state] && ['unavailable','unlisted'].includes(row.state) ? states[row.state] : stateLabel(row)));
    if (b) {
      const requirements=document.createElement('details');
      requirements.append(make('summary','Read the full commission'),make('p',b.brief),make('p',b.acceptance));
      body.append(requirements);
    }
  }
  function strip() {
    const lines=[];
    for (const id of ids) {
      const row=world.marker(id);
      if (!row || current().some(i=>i.id===id)) continue;
      lines.push((briefs.get(id)?.title ?? id)+' · '+stateLabel(row)+' · '+relative(row.since ?? row.at));
    }
    const recent=current().map(island=>({island,at:world.accepted.get(island.id)?.at ?? world.observed.get(island.id)}))
      .filter(item=>item.at).sort((a,b)=>new Date(b.at)-new Date(a.at)).slice(0,4);
    for (const {island,at} of recent) lines.push(island.title+' · Placed by '+island.author+' · '+relative(at));
    if (!lines.length) lines.push(connected?'No islands in progress.':'Showing the published atlas.');
    const next=JSON.stringify(lines);
    if (next===stripSignature) return;
    stripSignature=next;
    el('activity-list').replaceChildren(...lines.map(line=>make('li',line)));
  }
  function paint() {
    const built=new Map((frame?.islands ?? current()).map(i=>[i.id,i]));
    const past=new Set(frame?.outlines);
    const view=ids.map(id=>{
      const row=replaying && !frame?.end ? {state:built.has(id)?'built':past.has(id)?'historical':'empty',island:built.get(id)} : rowFor(id);
      const title=row.island?.title ?? briefs.get(id)?.title ?? id.toUpperCase();
      const visitors=replaying?[]:viewers.filter(p=>p.slot===id).map(p=>p.label);
      return {id,state:row.state,title,by:row.handle ?? row.island?.author,visitors,active:!replaying && selected===id,
        recent:!replaying && Date.now()-(world.observed.get(id) ?? 0)<15000,photo:imagePath(id,row.state)};
    });
    const next=JSON.stringify(view);
    if (next!==gridSignature) {
      gridSignature=next;
      const focused=document.activeElement?.closest('#berth-grid [data-slot]')?.dataset.slot;
      el('berth-grid').replaceChildren(...view.map(({id,state,title,by,visitors,active,recent,photo})=>{
        const enabled=!replaying && (briefs.has(id) || built.has(id));
        const cell=document.createElement(enabled?'button':'div');
        cell.dataset.slot=id; cell.dataset.state=state; cell.className='berth-cell'+(recent?' placed':'');
        const label=[coordinate(id),state==='empty'?'Open water':title,states[state],by,visitors.join(', ')].filter(Boolean).join(' · ');
        cell.setAttribute('aria-label',label); cell.title=label;
        if (enabled) {
          cell.type='button'; cell.setAttribute('aria-pressed',String(active));
          cell.onclick=()=>select(id,true);
          cell.onfocus=()=>{const {x,z}=islandCenter(id); peers?.move({x,y:z,slot:id});};
        }
        cell.append(make('strong',coordinate(id)));
        if (photo) { const img=document.createElement('img'); img.onerror=()=>img.remove(); img.src=photo; img.alt=''; img.loading='lazy'; cell.append(img); }
        if (state!=='empty') cell.append(make('small',states[state]));
        if (visitors.length) { const dot=make('span','● '+visitors.length); dot.className='peer'; dot.title=visitors.join(', '); cell.append(dot); }
        return cell;
      }));
      if (focused) el('berth-grid').querySelector('button[data-slot="'+focused+'"]')?.focus({preventScroll:true});
    }
    el('berth-note').textContent=replaying?'':briefs.size ? 'Select a berth to see its island or read its commission.' : 'Berth commissions are unavailable. The contributor desk lists current openings.';
    if (!replaying) strip();
    detail();
  }
  function reconcile() {
    if (!data) return;
    const islands=current();
    const sig=JSON.stringify([islands,data.missing]);
    const walking = document.body.classList.contains('on-shore') && location.hash.match(/^#walk-(i\d{3})$/)?.[1];
    const currentShore = walking && islands.find(i=>i.id===walking);
    const keepWalking = currentShore && JSON.stringify(currentShore) === JSON.stringify(sceneIslands.find(i=>i.id===walking));
    if (sig!==sceneSignature && !keepWalking && !replaying && new URL(location.href).searchParams.get('replay')!=='1') {
      showIslands({...data,islands},sceneSignature===undefined);
      sceneSignature=sig; sceneIslands=islands;
    }
    if (replaying) player?.updateEnd();
    count();
    paint();
  }
  const readLocal=poll(async(signal,cancelled)=>{
    const next=await loadIslands(signal,world.removed.size>0);
    if (cancelled.aborted) return;
    data=next; world.publish(next);
    briefs.clear(); for(const b of next.berths) if(isIslandId(b?.id)) briefs.set(b.id,b);
    reconcile();
    if (!playerStarted) {
      playerStarted=true;
      await player.sync();
      const id=location.hash.slice(1);
      if (!replaying && briefs.has(id) && !current().some(i=>i.id===id)) {
        select(id,true);
        el('berth-chart').scrollIntoView({block:'start'});
      }
    }
  },()=>{ if (!data) { showIslands(null); paint(); } });
  const readActivity=poll(async(signal,cancelled)=>{
    const url=desk('activity'); if (world.cursor!==null) url.searchParams.set('since',world.cursor);
    const page=await readDesk(url,signal); if (cancelled.aborted) return;
    const fresh=page.events?.length>0 && world.cursor!==null;
    world.activity(page); connected=true; reconcile();
    if (fresh) void readBoard();
  },()=>{ connected=false; world.live.clear(); reconcile(); });
  function visibility() {
    const on=!document.hidden;
    readLocal(on); readActivity(on); peers?.enable(on && !replaying && visitorsWanted);
  }
  function visitorControl() {
    el('visitors').setAttribute('aria-pressed',String(visitorsWanted));
    el('visitors').textContent=visitorsWanted?'Hide visitors':'Show visitors';
  }
  peers=presence({
    bounds:()=>({width:215,height:215,slots:new Set(ids)}),
    change(list,count){viewers=list; el('visitor-count').textContent=count?count+' here':''; if(data) paint();},
    unavailable(){ el('visitors').hidden=true; }
  });
  el('visitors').onclick=()=>{visitorsWanted=!visitorsWanted; visitorControl(); visibility();};
  reduced.addEventListener('change',()=>{if(reduced.matches){visitorsWanted=false;visitorControl();visibility();}});
  visitorControl();
  let playerStarted=false;
  player=playback({world:()=>({islands:current(),slots:ids.map(id=>({id}))}),reduced,
    mode(value){replaying=value;document.body.classList.toggle('atlas-replay',value);el('berth-heading').textContent=value?'Atlas replay':'Harbour register';visibility(); if(!value) queueMicrotask(reconcile);},
    draw(value){frame=value;paint();}
  });
  addEventListener('hashchange',()=>{queueMicrotask(reconcile);const id=location.hash.slice(1);if(isIslandId(id)) {
    select(id); if(briefs.has(id) && !current().some(i=>i.id===id)) {el('berth-title').focus(); el('berth-chart').scrollIntoView();}
  }});
  addEventListener('pagehide',()=>{readLocal(false);readActivity(false);peers.enable(false);});
  addEventListener('pageshow',visibility); document.addEventListener('visibilitychange',visibility);
  visibility();
  void readBoard();
}
