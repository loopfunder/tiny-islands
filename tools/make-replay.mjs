// Development capture. Serve a generated atlas first and supply an installed Playwright + ffmpeg.
import {mkdtemp, mkdir, rm, writeFile, rename} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {execFileSync} from 'node:child_process';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = new URL(process.argv[2] || 'http://localhost:8080/');
url.searchParams.set('replay','1');
const output = resolve(process.argv[3] || 'shots/atlas-history');
await mkdir(output,{recursive:true});
const temp = await mkdtemp(join(output,'.frames-'));
let browser;
try {
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH});
  const page=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'reduce'});
  await page.route('**/*',route => {
    const target=new URL(route.request().url());
    const history=target.origin==='https://loopfunder.com' && target.pathname==='/api/desk' && target.searchParams.get('action')==='timeline';
    return route.request().method()==='GET' && (target.origin===url.origin || history) ? route.continue() : route.abort();
  });
  await page.goto(url.href);
  const range=page.locator('#scrubber');
  await page.locator('#replay-panel[data-ready=true]').waitFor();
  await page.locator('body.atlas-replay').waitFor();
  const steps=Number(await range.getAttribute('max')), frames=Math.min(steps,160);
  const lines=[];
  for (let i=0; i<=frames; i++) {
    await range.evaluate((el,n) => { el.value=String(n); el.dispatchEvent(new Event('input')); },frames ? Math.round(steps*i/frames) : 0);
    await page.locator('#berth-grid img').evaluateAll(imgs => Promise.all(imgs.map(img=>{img.loading='eager'; return img.decode();})));
    const file='island-'+i+'.jpg';
    await page.screenshot({path:join(temp,file),type:'jpeg',quality:85});
    lines.push("file '"+file+"'",'duration '+(i===frames ? 1.5 : Math.min(40,steps*.25)/frames));
    if(i===frames) lines.push("file '"+file+"'");
  }
  await writeFile(join(temp,'frames.txt'),lines.join('\n')+'\n');
  execFileSync('ffmpeg',['-loglevel','error','-y','-f','concat','-safe','0','-i','frames.txt','-an','-vf','fps=12,format=yuv420p','-c:v','libvpx-vp9','-threads','2','-b:v','0','-crf','37','replay.webm'],{cwd:temp});
  await rename(join(temp,'island-'+frames+'.jpg'),join(output,'replay.jpg'));
  await rename(join(temp,'replay.webm'),join(output,'replay.webm'));
  console.log('Captured '+steps+' changes to '+output);
} finally { await browser?.close(); await rm(temp,{recursive:true,force:true}); }
