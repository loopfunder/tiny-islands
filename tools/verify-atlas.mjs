import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base=process.argv[2] || 'http://localhost:8080/';
const registry=JSON.parse(readFileSync(new URL('../islands/index.json',import.meta.url)));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,
 args:['--disable-webgl']});
try {
  for (const width of [375,1440]) {
    const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
    page.setDefaultTimeout(14000);
    const errors=[]; page.on('pageerror',e=>errors.push(e.message));
    const publicIsland=registry.islands.find(i=>i.id==='i006');
    const issued=registry.berths.find(b=>!registry.islands.some(i=>i.id===b.id));
    let local=registry, live=[], events=[], offline=false, timelines=0;
    const past={item_id:'i004',accepted_at:'2025-01-01',removed_at:'2025-01-02',handle:'~retired'};
    const present={item_id:'i004',accepted_at:'2025-01-03',removed_at:null,handle:'~present'};
    await page.route('**/islands/index.json',r=>r.fulfill({json:local}));
    await page.route('https://loopfunder.com/**',r=>{
      const u=new URL(r.request().url());
      assert.equal(r.request().method(),'GET');
      const cors={'Access-Control-Allow-Origin':'*'};
      if(u.pathname==='/js/world-presence.js')return r.fulfill({contentType:'text/javascript',headers:cors,
        body:`export function join(project,opts){window.testJoined=project;opts.onChange({count:2,visitors:[{slot:'${issued.id}',x:0,y:43,handle:'sailor'}]});return{move(p){window.testMove=p},leave(){window.testLeft=true}}}`});
      assert.equal(u.searchParams.get('project'),'tiny-islands');
      if(offline)return r.abort();
      if(u.searchParams.get('action')==='timeline'){
        timelines++;return r.fulfill({headers:cors,json:{project:'tiny-islands',items:[past,present]}});
      }
      const since=Number(u.searchParams.get('since')||0);
      return r.fulfill({headers:cors,json:{cursor:String(events.at(-1)?.seq ?? 0),live,events:events.filter(e=>e.seq>since)}});
    });
    await page.clock.install();
    await page.goto(base+'#'+issued.id);
    await page.locator('#island-list .entry').first().waitFor();
    assert.equal(await page.locator('#island-list .entry').count(),registry.islands.length);
    assert.equal(await page.locator('#berth-grid button[data-state=open]').count(),27);
    const cell=id=>page.locator('#berth-grid [data-slot="'+id+'"]');
    const tick=async()=>{await page.clock.fastForward(15010);await new Promise(r=>setTimeout(r,150));};
    await page.waitForFunction(()=>document.activeElement?.id==='berth-title');
    await cell(issued.id).click();
    assert.equal(await page.locator('#berth-content a').getAttribute('href'),'https://loopfunder.com/help-build/tiny-islands?claim='+issued.id);
    await page.locator('#berth-content img').evaluate(el=>el.decode());
    assert.match(await page.locator('#berth-content').textContent(),/dock/i);
    await page.locator('#visitors').click();await page.waitForFunction(()=>window.testJoined==='tiny-islands');
    await cell(issued.id).focus();await page.waitForFunction(()=>window.testMove?.slot);
    assert.equal(await cell(issued.id).locator('.peer').count(),1);
    await page.locator('#visitors').click();
    for(const state of ['claimed','submitted','checked','agreeing']) {
      live=[{item_id:issued.id,state,handle:'~sailor',since:new Date().toISOString()}];await tick();
      await page.waitForFunction(({id,state})=>document.querySelector('[data-slot="'+id+'"]').dataset.state===state,{id:issued.id,state});
      assert.match(await page.locator('#activity-list').textContent(),/~sailor/);
      assert.equal(await page.locator('#berth-content a').count(),0);
    }
    live=[]; events=[{seq:1,kind:'released',item_id:issued.id}];await tick();
    assert.equal(await cell(issued.id).getAttribute('data-state'),'open');
    await page.locator('#island-list .entry[href="#i004"]').click();
    await page.waitForFunction(()=>document.getElementById('port-title').textContent.includes('Saltwind'));
    assert.match(await page.locator('#port-by').textContent(),/orchard-ironworker/);
    // The desk can withdraw a plate before Pages. Reopen the issued berth safely.
    events.push({seq:2,kind:'removed',item_id:publicIsland.id});await tick();
    await cell(publicIsland.id).click();
    assert.match(await page.locator('#berth-content a').getAttribute('href'),new RegExp('claim='+publicIsland.id+'$'));
    assert.equal(await page.locator('#island-list .entry[href="#'+publicIsland.id+'"]').count(),0);
    local={...registry,islands:registry.islands.filter(i=>i.id!==publicIsland.id)};
    await tick();
    events.push({seq:3,kind:'accepted',item_id:publicIsland.id,handle:'~returned',at:new Date().toISOString()});await tick();
    assert.equal(await cell(publicIsland.id).getAttribute('data-state'),'accepted');
    local=registry;await tick();
    await page.locator('#island-list .entry[href="#'+publicIsland.id+'"]').waitFor();
    assert.match(await page.locator('#activity-list').textContent(),new RegExp(publicIsland.author));
    const liveLayout=await page.locator('#berth-grid [data-slot]').evaluateAll(els=>els.map(e=>[e.dataset.slot,e.dataset.state]));
    await page.locator('#replay-link').click();
    await page.locator('#replay-panel[data-ready=true]').waitFor();
    assert.equal(await page.locator('#berth-grid [data-state=built]').count(),0);
    const bar=page.locator('#scrubber');
    const seek=n=>bar.evaluate((e,n)=>{e.value=String(n);e.dispatchEvent(new Event('input'));},n);
    const max=Number(await bar.getAttribute('max'));let historical=false;
    for(let n=1;n<=max;n++){await seek(n);historical ||= await page.locator('#berth-grid [data-state=historical]').count()>0;}
    assert.equal(historical,false,'a removed island must not appear in the replay');assert.equal(await page.locator('#berth-grid [data-state=built]').count(),registry.islands.length);
    assert.deepEqual(await page.locator('#berth-grid [data-slot]').evaluateAll(els=>els.map(e=>[e.dataset.slot,e.dataset.state])),liveLayout);
    await page.locator('#speed').selectOption('16');
    await page.locator('#play').click();await page.clock.runFor(20);await page.locator('#play').click();
    await page.locator('#back-live').click();assert.equal(timelines,1);
    assert.equal(await page.locator('.directory').isVisible(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    offline=true;
    await page.goto(base+'?replay=1');await page.locator('#replay-panel[data-ready=true]').waitFor();
    assert.match(await page.locator('#replay-source').textContent(),/Published order/);
    await seek(Number(await bar.getAttribute('max')));
    assert.equal(await page.locator('#berth-grid [data-state=built]').count(),registry.islands.length);
    assert.deepEqual(errors,[]);
    await page.close();console.log(width+'px · issued berth, 6 credits, 27 open, 2D selection and credit, presence, four live states, withdrawal/republish, replay and offline fallback');
  }
}finally{await browser.close();}
