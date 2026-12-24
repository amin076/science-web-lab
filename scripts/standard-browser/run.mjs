// Use against a disposable, loopback-only preview. No app/user credentials.
import { chromium } from "playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { evaluate } from "../../src/platform/lab/checks.js";

const origin = new URL(process.env.ESBIKO_TEST_BASE_URL || "http://127.0.0.1:4173");
assert.equal(origin.protocol, "http:");
assert(["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname));
const baseline = process.argv.includes("--baseline");
const compact = process.argv.includes("--compact");
const query = process.argv.includes("--standalone") ? "?labPrivate=1" : "?embed=mcp-app";
const profiles = JSON.parse(readFileSync(fileURLToPath(new URL("../../src/platform/lab/activities.json",import.meta.url))));
const out = resolve(process.env.LAB_OUTPUT || "artifacts/standard-browser");
mkdirSync(out, {recursive:true});
const save = (name, data) => writeFileSync(resolve(out, name + ".json"), JSON.stringify(data,null,2) + "\n");
const all = JSON.parse(readFileSync(fileURLToPath(new URL("../../functions/api/data/platformCatalog.generated.json",import.meta.url))));
const ids = process.argv.slice(2).filter(x=>!x.startsWith("--"));
const labs = all.filter(x=>!ids.length || ids.includes(x.id));
assert.equal(new Set(labs.map(x=>x.id)).size,ids.length||all.length);
assert(labs.length);
const sizes = [{width:1280,height:800},{width:390,height:844}];
const maxWorkers = Math.min(labs.length,process.env.LAB_WORKERS === "1" ? 1 : 2);
const browser = await chromium.launch({headless:true,
  args:["--enable-webgl","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--disable-dev-shm-usage","--mute-audio",
    ...(compact ? ["--disable-accelerated-2d-canvas"] : [])]});
const report = {
  notes:"A pass covers first-load, document width and shell interaction. Inspect review flags for offscreen controls and flat/empty buffers even when route checks pass.",
  baseline,query,interaction:compact?"Mouse opens the guide, keyboard moves the slider, native DOM activation navigates the tabs and saves observations.":"Mouse and keyboard.",
  browser: browser.version(),
  source: origin.origin,
  device: "Headless Chromium, desktop then same page resized to phone CSS pixels. Software WebGL. No physical device.",
  scope: "Initial route, visible surface, rendered control geometry, shell and guide (after upgrade). Does not establish physics, visuals, or full operability.",
  planned: labs.length, results: []
};

function inspect() {
  const body = document.body.innerText || "";
  const rect = el => el.getBoundingClientRect();
  function shown(el) {
    const box = rect(el), style = getComputedStyle(el);
    return box.width>2 && box.height>2 && style.display!=="none" && style.visibility!=="hidden" && style.opacity!=="0";
  }
  function fits(el) {
    const b = rect(el);
    let left = Math.max(b.left,0), right=Math.min(b.right,innerWidth);
    let top = Math.max(b.top,0), bottom=Math.min(b.bottom,innerHeight);
    for(let p=el.parentElement;p;p=p.parentElement){
      const outer=rect(p), style=getComputedStyle(p);
      if(style.overflowX!=="visible"){left=Math.max(left,outer.left);right=Math.min(right,outer.right);}
      if(style.overflowY!=="visible"){top=Math.max(top,outer.top);bottom=Math.min(bottom,outer.bottom);}
    }
    return [Math.max(0,Math.round(right-left)),Math.max(0,Math.round(bottom-top))];
  }
  const controls = Array.from(document.querySelectorAll("button,input,select,textarea,[role='button'],[role='slider']"))
    .filter(el=>shown(el) && !el.closest("[data-lab-guide],[data-lab-toolbar]") && !["Back","Back to Lab"].includes(el.getAttribute("aria-label")));
  const live = controls.filter(el=>!el.disabled && el.getAttribute("aria-disabled")!=="true");
  const seen = live.filter(el=>fits(el).every(n=>n>2));
  const label = el => (el.getAttribute("aria-label")||el.title||el.innerText||el.type||el.tagName).trim().slice(0,55);
  const offscreen = live.filter(el=>rect(el).right<=0 || rect(el).left>=innerWidth);
  const centerHits = seen.filter(el=>{
    const b=rect(el), target=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
    return target===el || el.contains(target);
  });
  const canvasDimensions = [...document.querySelectorAll("canvas")].map(c=>[c.clientWidth,c.clientHeight]);
  const surfaces=Array.from(document.querySelectorAll("canvas,svg,video,iframe,img")).filter(el=>
    shown(el) && rect(el).width>80 && rect(el).height>55).map(el=>{
      const b=rect(el);
      return {type:el.tagName.toLowerCase(),width:Math.round(b.width),height:Math.round(b.height),visible:fits(el),
        ...(el instanceof HTMLCanvasElement ? {buffer:[el.width,el.height]}:{})};
    });
  const fallback = !!document.querySelector(".lab-fallback");
  const issue = fallback ? "Fallback active" : body.match(/Simulation crashed|Simulation not found|Experiment not found|Loading simulation|Rotate your device|Something went wrong|WebGL.{0,22}(?:unavailable|not available|disabled|not supported)|Your browser does not support WebGL/i)?.[0] || null;
  const scrollWidth = Math.max(document.documentElement.scrollWidth,document.body.scrollWidth);
  const header = document.querySelector("[data-esbiko-lab]");
  return {width:innerWidth,height:innerHeight,scrollWidth,overflowX:Math.max(0,scrollWidth-innerWidth),issue,
    shell:header?.getAttribute("data-esbiko-lab")??null,build:header?.dataset.labBuild,
    dimension:Number(header?.dataset.dimension) || null,fallback,text:body.replace(/\s+/g," ").slice(0,175),
    canvasDimensions, surfaces:surfaces.slice(0,8), surfaceCount:surfaces.length,
    visibleSurfaceCount:surfaces.filter(s=>s.visible[0]>80&&s.visible[1]>55).length,
    controls:{rendered:controls.length,enabled:live.length,inViewport:seen.length,hit: centerHits.length,
      offscreenX:offscreen.length,offscreenExamples:offscreen.slice(0,4).map(label),examples:centerHits.slice(0,6).map(label)}};
}

// Sample the actual back buffer just after the render loop. Some WebGL
// contexts discard frames. A flat sample is an investigation signal only.
async function canvasProbe() {
  const surface = [...document.querySelectorAll("canvas")].filter(c =>
    c.clientWidth>48 && c.clientHeight>48 && c.width>0 && c.height>0
  ).sort((a,b)=>b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight)[0];
  if(!surface)return {state:"no-visible-canvas"};
  const sample=document.createElement("canvas");
  sample.width=96;sample.height=64;
  const ctx=sample.getContext("2d",{willReadFrequently:true});
  try {
    let best;
    for(let i=1;i<=4;i++){
      await new Promise(resolve=>{
        const timer=setTimeout(resolve,600);
        requestAnimationFrame(()=>{clearTimeout(timer);resolve()});
      });
      ctx.clearRect(0,0,96,64);
      ctx.drawImage(surface,0,0,96,64);
      let dark=255,light=0,opaque=0;
      const data=ctx.getImageData(0,0,96,64).data, colors=new Set();
      for(let n=0;n<data.length;n+=4){
        if(data[n+3]===0)continue;
        opaque++;
        const v=Math.max(data[n],data[n+1],data[n+2]);
        dark=Math.min(dark,v);light=Math.max(light,v);
        colors.add((data[n]<<16)|(data[n+1]<<8)|data[n+2]);
      }
      const evidence={state:"flat-or-discarded",colors:colors.size,min:opaque?dark:null,max:opaque?light:null,opaque,attempt:i};
      if(colors.size>=5 && (light-dark)>12)return {...evidence,state:"color-variation"};
      if(!best||best.colors<evidence.colors)best=evidence;
    }
    return best;
  }catch(e){return {state:"unreadable",reason:e.name};}
}

async function activate(page,locator) {
  await locator.waitFor({state:"visible",timeout:6500});
  const position=await locator.evaluate(el=>{
    let b=el.getBoundingClientRect();
    if(b.left<0 || b.top<0 || b.right>innerWidth || b.bottom>innerHeight){
      el.scrollIntoView({behavior:"instant",block:"nearest",inline:"nearest"});
      b=el.getBoundingClientRect();
    }
    const x=b.left+b.width/2,y=b.top+b.height/2;
    const target=document.elementFromPoint(x,y);
    return {x,y,hit:target===el||el.contains(target)};
  });
  if(position.hit)await page.mouse.click(position.x,position.y);
  else await locator.click({timeout:5500});
  return position.hit;
}

async function checkGuide(page,size,profile) {
  const open=page.locator("[data-lab-guide]").first();
  const centerIsTarget=await activate(page,open);
  const dialog=page.locator("dialog.lab-dialog[open]").first();
  await dialog.waitFor({state:"visible",timeout:6500});
  const probe=()=>dialog.evaluate(el=>({
    text:el.innerText.replace(/\s+/g," ").slice(0,100),
    length:el.innerText.length,
    overflowX:Math.max(0,el.scrollWidth-el.clientWidth)
  }));
  const panel=await probe();
  const reference=dialog.locator("[data-lab-reference]").first();
  const notes=dialog.locator("[data-lab-notes]").first();
  await activate(page,reference);
  const ref=await probe();
  // Match rendered values to the declared function. This is not an
  // independent validation of the exercise's mathematical assumptions.
  const exercise={};
  if (size.width>700) {
    const slider=dialog.locator("[data-lab-slider]");
    const output=dialog.locator("[data-lab-output]");
    const take=async()=>{
      const x=Number(await slider.inputValue());
      const expected=Number(evaluate(profile,x).toPrecision(6));
      const displayed=(await output.innerText()).trim();
      return {x,displayed,expected,match:displayed===(expected+" "+profile.exercise.yUnit).trim()};
    };
    exercise.start=await take();
    const {lo,hi}=profile.exercise;
    const lower=evaluate(profile,lo),upper=evaluate(profile,hi);
    const key=Math.abs(lower-exercise.start.expected)>Math.abs(upper-exercise.start.expected)?"Home":"End";
    await slider.press(key,{timeout:4500});
    exercise.changed=await take();
    const save=dialog.locator("[data-lab-add]");
    await save.press("Enter",{timeout:4500});
  }
  await activate(page,notes);
  const notebook=await probe();
  const observations=dialog.locator("article").filter({hasText:/#1 · reference/});
  const savedReference=await observations.first().waitFor({state:"visible",timeout:1800}).then(()=>true,()=>false);
  exercise.ok=savedReference && (size.width<=700 || !!(exercise.start.match&&exercise.changed.match
    && exercise.start.x!==exercise.changed.x && exercise.start.displayed!==exercise.changed.displayed));
  const reader=dialog.locator("[data-lab-read]").first();
  const liveAvailable=await reader.isVisible();
  if(liveAvailable && size.width>700){
    await reader.press("Enter",{timeout:4500});
    const row=dialog.locator("article").filter({hasText:/#2 · live/});
    exercise.liveRow=await row.first().waitFor({state:"visible",timeout:2500}).then(()=>true,()=>false);
    if(!exercise.liveRow)exercise.liveNotice=await dialog.locator(".lab-notice").allTextContents();
  }
  const tabsChanged=(panel.length!==ref.length||panel.text!==ref.text)
    && (ref.length!==notebook.length||ref.text!==notebook.text);
  if(size.width>700)await page.keyboard.press("Escape");
  else await activate(page,dialog.locator("[data-lab-close]").first());
  await dialog.waitFor({state:"hidden",timeout:6000});
  return {centerIsTarget,opened:true,closed:true,dismissedBy:size.width>700?"Escape":"close-button",
    guide:panel,reference:ref,notes:notebook,tabsChanged,exercise,savedReference,liveAvailable,
    overflowX:Math.max(panel.overflowX,ref.overflowX,notebook.overflowX)};
}

// Keep the same cross-screen notebook assertions on software WebGL machines
// while limiting back-and-forth between Chromium and Node for each animation.
async function compactGuide(page,size,profile) {
  const desktop=size.width>700;
  const point=await page.evaluate(()=>{
    const open=document.querySelector("[data-lab-guide]"), b=open.getBoundingClientRect();
    const x=b.left+b.width/2, y=b.top+b.height/2;
    return {x,y,hit:open.contains(document.elementFromPoint(x,y))};
  });
  assert(point.hit,"Guide button obscured");
  await page.mouse.click(point.x,point.y);
  const measure=(x,displayed)=>{
    const expected=Number(evaluate(profile,x).toPrecision(6));
    return {x,displayed,expected,match:displayed===(expected+" "+profile.exercise.yUnit).trim()};
  };
  const first=await page.evaluate(async desktop=>{
    const d=document.querySelector("dialog.lab-dialog[open]");
    if(!d)throw Error("Guide did not open");
    const panel=()=>({text:d.innerText.replace(/\s+/g," ").slice(0,100),
      length:d.innerText.length,overflowX:Math.max(0,d.scrollWidth-d.clientWidth)});
    const guide=panel();
    d.querySelector("[data-lab-reference]").click();
    await new Promise(resolve=>setTimeout(resolve,0));
    const reference=panel();
    const input=d.querySelector("[data-lab-slider]");
    if(desktop)input.focus();
    return {guide,reference,x:input.valueAsNumber,displayed:d.querySelector("[data-lab-output]").innerText.trim()};
  },desktop);
  const exercise={};
  if(desktop){
    exercise.start=measure(first.x,first.displayed);
    const {lo,hi}=profile.exercise, y=exercise.start.expected;
    await page.keyboard.press(Math.abs(evaluate(profile,lo)-y)>Math.abs(evaluate(profile,hi)-y)?"Home":"End");
  }
  const last=await page.evaluate(async desktop=>{
    const d=document.querySelector("dialog.lab-dialog[open]");
    const tick=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const click=async name=>{
      const button=d.querySelector("[data-lab-"+name+"]");
      if(!button?.getClientRects().length)throw Error("Hidden control "+name);
      button.click();await tick(0);
    };
    const x=d.querySelector("[data-lab-slider]").valueAsNumber;
    const displayed=d.querySelector("[data-lab-output]").innerText.trim();
    if(desktop)await click("add");
    await click("notes");
    const notes={text:d.innerText.replace(/\s+/g," ").slice(0,100),
      length:d.innerText.length,overflowX:Math.max(0,d.scrollWidth-d.clientWidth)};
    const savedReference=d.innerText.includes("#1 · reference");
    const liveAvailable=!!d.querySelector("[data-lab-read]")?.getClientRects().length;
    const live={};
    if(liveAvailable&&desktop){
      await click("read");
      for(let i=0;i<15&&!d.innerText.includes("#2 · live");i++)await tick(60);
      live.liveRow=d.innerText.includes("#2 · live");
      if(!live.liveRow)live.liveNotice=d.querySelector(".lab-notice")?.innerText;
    }
    if(!desktop)await click("close");
    return {x,displayed,notes,savedReference,liveAvailable,live};
  },desktop);
  if(desktop){
    exercise.changed=measure(last.x,last.displayed);
    Object.assign(exercise,last.live);
    await page.keyboard.press("Escape");
  }
  const {guide,reference}=first;
  const {notes,savedReference,liveAvailable}=last;
  exercise.ok=savedReference&&(!desktop||!!(exercise.start.match&&exercise.changed.match
    &&first.x!==last.x&&first.displayed!==last.displayed));
  // Poll the dialog state even if slow GPU frames are backlogged.
  await page.waitForFunction(()=>!document.querySelector("dialog.lab-dialog[open]"),null,{polling:80,timeout:8000});
  return {centerIsTarget:point.hit,opened:true,closed:true,dismissedBy:desktop?"Escape":"close-button",
    guide,reference,notes,tabsChanged:guide.text!==reference.text&&reference.text!==notes.text,
    exercise,savedReference,liveAvailable,overflowX:Math.max(guide.overflowX,reference.overflowX,notes.overflowX)};
}

const scrub = s=>String(s).replace(/([?&])\S*/g,"").slice(0,280);
async function audit(lab) {
  const result={id:lab.id,engine:lab.engine,status:lab.status,errors:[],localErrors:[],diagnostics:[],blocked:[],screens:[],pass:false};
  const started=Date.now();
  const context=await browser.newContext({viewport:sizes[0],serviceWorkers:"block",permissions:[],deviceScaleFactor:1});
  const deadline=setTimeout(()=>{
    result.timeout=true;
    context.close().catch(()=>{});
  },Number(process.env.LAB_TIMEOUT_MS)||60000);
  await context.route("**/*",r=>{
    const url=new URL(r.request().url());
    if (url.origin===origin.origin) return r.continue();
    if(!result.blocked.includes(url.origin))result.blocked.push(url.origin);
    return r.abort();
  });
  await context.routeWebSocket("**/*",ws=>ws.close());
  const page=await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror",e=>{if(result.errors.length<8)result.errors.push(scrub(e.message));});
  page.on("response",r=>{
    const url=new URL(r.url());
    if(url.origin===origin.origin&&r.status()>=400&&result.localErrors.length<10)result.localErrors.push([url.pathname,r.status()]);
  });
  page.on("console",m=>{
    if(m.type()!=="error"||/Failed to load resource: net::ERR_FAILED|blocked by client/i.test(m.text()))return;
    const msg=scrub(m.text());
    if(result.diagnostics.length<6&&!result.diagnostics.includes(msg))result.diagnostics.push(msg);
  });
  try {
    const url=new URL("/experiments/"+encodeURIComponent(lab.id)+"/run"+query,origin);
    const response=await page.goto(url.href,{waitUntil:"domcontentloaded",timeout:25000});
    assert(response.ok(),"Bad local response");
    await page.waitForFunction(required=>{
      const text=document.body?.innerText||"";
      if (/Simulation crashed|Simulation not found|Experiment not found/.test(text))return true;
      if (required&&!document.querySelector("[data-esbiko-lab]"))return false;
      return !/Loading simulation/i.test(text) && (!!document.querySelector("canvas,iframe,video")||
        (document.querySelector(".lab-live")?.innerText||text).trim().length>40||!!document.querySelector(".lab-fallback"));
    },!baseline,{timeout:18000});
    for(const size of sizes) {
      if(size!==sizes[0])await page.setViewportSize(size);
      await page.waitForTimeout(compact?240:size===sizes[0]?520:360);
      let view=await page.evaluate(inspect);
      if(view.issue?.toLowerCase()==="loading simulation"){
        await page.waitForFunction(()=>!/loading simulation/i.test(document.body.innerText),null,{timeout:12000});
        view=await page.evaluate(inspect);
      }
      if(!view.visibleSurfaceCount && !view.issue && lab.id!=="evolution-of-life") {
        await page.waitForFunction(()=>[...document.querySelectorAll("canvas,iframe,svg,video,img")].some(el=>{
          const b=el.getBoundingClientRect();
          return b.width>80 && b.height>55 && b.left<innerWidth && b.top<innerHeight;
        }),null,{timeout:3500}).catch(()=>{});
        view=await page.evaluate(inspect);
      }
      if(size===sizes[0] && !process.argv.includes("--no-pixels")){
        view.sample=await page.evaluate(canvasProbe);
      }
      result.screens.push(view);
      if(!baseline) {
        try{view.guide=await (compact?compactGuide:checkGuide)(page,size,profiles[lab.id]);}
        catch(e){view.guide={error:scrub(e.message)};await page.keyboard.press("Escape").catch(()=>{});}
      }
      if(process.env.LAB_SHOTS==="1")await page.screenshot({path:resolve(out,lab.id+"-"+size.width+".png")});
    }
    result.review = [];
    for (const v of result.screens) {
      const note=s=>result.review.push(v.width+"px: "+s);
      if(!v.visibleSurfaceCount&&lab.id!=="evolution-of-life")note("no large surface in current viewport");
      if(v.controls.offscreenX)note("offscreen controls (check scroll reachability)");
      if(v.sample&&v.sample.state!=="color-variation"&&lab.id!=="evolution-of-life")note(v.sample.state);
      if(v.guide?.error)note(v.guide.error);
      if(v.guide?.exercise?.liveRow===false)note("Live reading missing");
    }
    result.pass = !result.errors.length && !result.localErrors.length &&
      result.screens.every(v=>!v.issue && !v.overflowX && (v.visibleSurfaceCount>0 || v.controls.hit>=2)
        && (baseline || (v.shell===lab.id && v.dimension===profiles[lab.id].dimension && v.build && v.guide?.centerIsTarget
          && v.guide.closed && v.guide.tabsChanged && v.guide.exercise.ok && !v.guide.overflowX)));
  }catch(e){
    result.failure=scrub(e.message);
    result.lastView=await page.evaluate(inspect).catch(()=>null);
  }finally{
    clearTimeout(deadline);
    await context.close().catch(()=>{});
    result.ms=Date.now()-started;
  }
  return result;
}
async function worker(queue) {
  for(const lab of queue) {
    console.log("Starting",lab.id);
    const result=await audit(lab);
    save(result.id,result);
    report.results.push(result);
    report.passed=report.results.filter(r=>r.pass).length;
    save("results",report);
    console.log(report.results.length,result.id,result.pass?"ok":"FLAG",result.ms+"ms",result.screens[0]?.sample?.state||"",
      result.screens.map(v=>[v.visibleSurfaceCount,v.controls.hit,v.controls.offscreenX,v.overflowX].join("/")).join(" "),result.failure||"");
  }
}
try {
  // A single queue for 3D contexts avoids competing software renderers.
  const queues=maxWorkers===1 ? [labs] : [labs.filter(l=>profiles[l.id].dimension===2),labs.filter(l=>profiles[l.id].dimension===3)];
  const cost=lab=>/archimedes-principle/.test(lab.id)?2:/solar-system|moon-lander|lens-mirror-3d/.test(lab.id)?1:0;
  for(const queue of queues)queue.sort((a,b)=>cost(a)-cost(b));
  await Promise.all(queues.map(worker));
  assert.equal(report.results.length,labs.length);
  if(report.passed!==labs.length)process.exitCode=1;
} finally { await browser.close(); }
