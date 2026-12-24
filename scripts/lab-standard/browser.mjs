import {chromium} from 'playwright';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import receipt from '../../functions/api/data/labStandard.generated.json' with {type:'json'};
const base=new URL(process.env.ESBIKO_TEST_BASE_URL||'http://127.0.0.1:4173');
assert(base.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(base.hostname));
const out=resolve(process.env.LAB_RECOVERY_OUT||'artifacts/lab-recovery');
mkdirSync(out,{recursive:true});
const browser=await chromium.launch({args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--mute-audio']});
const report={revision:receipt.revision,browser:browser.version(),tests:[]};
const save=()=>writeFileSync(resolve(out,'results.json'),JSON.stringify(report,null,2));
async function run(kind,lab,action,disable=false) {
  const row={id:lab.id,kind,pass:false,errors:[],blocked:[],csp:[]};
  report.tests.push(row);
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844},reducedMotion:'reduce',acceptDownloads:true});
  page.setDefaultTimeout(16000);
  page.on('pageerror',e=>row.errors.push(e.message.slice(0,180)));
  page.on('console',m=>{if(m.type()==='error'&&/Content Security Policy/i.test(m.text()))row.csp.push(m.text().slice(0,180))});
  await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin===base.origin)return r.continue();
    row.blocked.push(u.hostname);return r.abort();
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  if(disable)await page.addInitScript(()=>{
    const original=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(key,...args) {
      return /webgl/i.test(key)?null:original.call(this,key,...args);
    };
  });
  try{
    await page.goto(new URL(lab.route+'?labPrivate=1',base).href,{waitUntil:'domcontentloaded',timeout:30000});
    const root=page.locator('[data-esbiko-lab]');
    assert.equal(await root.getAttribute('data-esbiko-lab'),lab.id);
    assert.equal(await root.getAttribute('data-lab-build'),receipt.revision);
    await action(page,row);
    row.pass=!row.errors.length&&!row.csp.length;
  }catch(e){row.error=String(e.message).slice(0,360);}
  finally{save();console.log(row.id,kind,row.pass,row.error||'');await page.close().catch(()=>{})}
}
async function download(page,button){
  const next=page.waitForEvent('download');await button.click();
  return readFileSync(await (await next).path(),'utf8');
}
const select=id=>receipt.labs.find(l=>l.id.endsWith('.'+id));
const readLive=async p=>{
  await p.locator('[data-lab-read]').click();
  await p.locator('dialog article').filter({hasText:/· live/}).first().waitFor();
};
try{
 if(!process.argv.includes('--only-loss')){
  await run('notebook',select('simple-pendulum'),async(p,r)=>{
    await p.locator('[data-lab-guide]').focus();await p.keyboard.press('F2');
    const d=p.locator('dialog[open]');await d.waitFor();
    await d.locator('textarea').first().fill('آونگ بلندتر کندتر است');
    await d.locator('[data-lab-reference]').click();
    await d.locator('[data-lab-slider]').press('End');
    await d.locator('[data-lab-add]').click();
    await d.locator('[data-lab-notes]').click();await readLive(p);
    await d.getByLabel('Observation and units').fill('=1+2');
    await d.getByText('Add observation',{exact:true}).click();
    const str=await download(p,d.locator('[data-lab-json]')),b=JSON.parse(str);
    assert.equal(b.version,receipt.revision);assert.equal(b.prediction,'آونگ بلندتر کندتر است');
    r.rows=b.notes.map(n=>n.kind);assert.deepEqual(r.rows,['reference','live','manual']);
    const csv=await download(p,d.locator('[data-lab-csv]'));assert(csv.includes("'=1+2"));
    const upload=data=>d.locator('input[type=file]').setInputFiles({name:'book.json',mimeType:'application/json',buffer:Buffer.from(data)});
    await upload(JSON.stringify({...b,id:'other'}));await d.getByText(/Could not import/).waitFor();
    await upload(str);await d.getByText('Replace notebook',{exact:true}).click();
    await d.getByText(/Imported observations\./).waitFor();
    await p.keyboard.press('F2');await d.waitFor({state:'hidden'});
    assert(await p.locator('[data-lab-guide]').evaluate(el=>el===document.activeElement));
    r.importAndFocus=true;
    r.reflow=[];
    for(const dir of ['rtl','ltr']){
      await p.evaluate(dir=>{document.documentElement.dir=dir;document.documentElement.style.fontSize='200%'},dir);
      await p.locator('[data-lab-guide]').click();
      const widths=await d.evaluate(el=>[el.scrollWidth,el.clientWidth]);
      r.reflow.push({dir,widths});assert(widths[0]<=widths[1]+1);
      await p.keyboard.press('Escape');await d.waitFor({state:'hidden'});
    }
  });
  await run('standalone',select('html-reference-projectile'),async(p,r)=>{
    await p.locator('#lab-area summary').first().click();
    await p.locator('#lab-angle').press('Home');await p.locator('#lab-save').click();
    await p.locator('#lab-live').click();
    const b=JSON.parse(await download(p,p.locator('#lab-json')));
    r.rows=b.notes.map(n=>n.kind);assert.deepEqual(r.rows,['reference','live']);
    assert.equal(b.notes[0].y,0);assert.equal(b.notes[1].data.simulationId,b.id);assert(b.notes[1].data.physics);
    assert((await download(p,p.locator('#lab-csv'))).includes('elapsedSeconds'));
    p.once('dialog',d=>d.accept());
    await p.locator('#lab-import').setInputFiles({name:'book.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(b))});
    await p.getByText(/Imported 2 rows/).waitFor();
    for (const width of [390,1280]){
      await p.setViewportSize({width,height:800});
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
  });
  for(const lab of receipt.labs.filter(l=>l.dimension===3))await run('no-webgl',lab,async(p,r)=>{
    if(lab.id==='astronomy.space.solar-system-v2'){
      await p.locator('[data-orbit-map="2d"]').waitFor();
      await p.locator('[data-agent-action="pause"]').click();
      await p.locator('[data-agent-action="play"]').waitFor();
      await p.locator('[data-lab-guide]').click();
      await p.locator('[data-lab-reference]').click();
      const ref=p.locator('dialog [data-lab-add]').first();
      await ref.click();await p.getByText(/Saved observation 1/).waitFor();
      r.map2d=true;return;
    }
    const f=p.locator('.lab-fallback');
    await f.waitFor();assert.equal(await p.locator('.lab-live canvas').count(),0);
    const slider=f.locator('input[type=range]'),out=f.locator('output');
    const value=await out.textContent();r.before=value;
    for(const key of ['End','Home']){await slider.press(key);r.after=await out.textContent();if(value!==r.after)break}
    assert.notEqual(r.before,r.after);
    await f.locator('[data-lab-add]').click();await f.getByText(/Saved observation 1/).waitFor();
    await f.getByText('Retry original view').click();await f.getByText(/still unavailable/).waitFor();
    r.table=await f.locator('tbody tr').count();assert(r.table>1);
  },true);
 }
 await run('context-loss',select('coulomb-law-3d'),async(p,r)=>{
   await p.setViewportSize({width:840,height:620});
   const ready=()=>p.waitForFunction(()=>[...document.querySelectorAll('.lab-live canvas')].some(c=>{
     const gl=c.getContext('webgl2');return gl&&!gl.isContextLost()&&c.width>50;
   }),null,{timeout:35000});
   await ready();
   r.lost=await p.evaluate(()=>{
     const canvas=[...document.querySelectorAll('.lab-live canvas')].find(c=>c.getContext('webgl2'));
     const ext=canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
     if(!ext)return false;ext.loseContext();return true;
   });
   assert(r.lost);
   await p.locator('.lab-fallback').getByText(/context was lost/).waitFor();
   await p.locator('.lab-fallback [data-lab-add]').click();
   await p.getByText('Retry original view').click();await ready();
   await p.getByLabel('Open notebook').click();
   await p.locator('dialog article').filter({hasText:/#1 · reference/}).waitFor();
   r.restored=true;
 });
} finally{await browser.close()}
report.passed=report.tests.filter(t=>t.pass).length;
save();assert.equal(report.passed,report.tests.length);
