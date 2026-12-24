// Desktop headless Chromium and CSS viewports, not physical devices.
// Repeats are independent contexts. A warm visit reuses only that context and tab.
// Run from a trusted checkout with a local Vite preview and no production credentials.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";

const base = new URL(process.env.ESBIKO_TEST_BASE_URL || "http://127.0.0.1:4243");
assert.equal(base.protocol,"http:");
assert(["127.0.0.1","localhost","[::1]"].includes(base.hostname));
const out = resolve(process.env.PERF_OUT || "artifacts/science-performance");
mkdirSync(out,{recursive:true});
const viewports = [[360,740],[768,1024],[1366,768],[1920,1080],[1440,900]];
const ids = ["physics.mechanics.simple-pendulum","physics.electricity.coulomb-law-3d"];
const targets = process.argv.slice(2);
const reps = Number(process.env.PERF_REPEATS || 2);
assert(Number.isInteger(reps) && reps > 0 && reps <= 10);
function summarize(data) {
  // Unweighted per-visit medians keep a high-frame-rate run from dominating.
  function median(values) {
    const a = values.filter(Number.isFinite).sort((x, y) => x - y);
    if (!a.length) return null;
    const middle = Math.floor(a.length / 2);
    return Number((a.length % 2 ? a[middle] : (a[middle-1] + a[middle])/2).toFixed(3));
  }
  const collected = data.rows.filter(r => r.ok);
  const aggregate = rows => {
    const cold = rows.filter(r => r.mode === "cold"), warm = rows.filter(r => r.mode === "warm");
    const paired = warm.filter(r => Number.isFinite(r.recordingLossPercent));
    return {
      visits: rows.length, coldVisits: cold.length, warmVisits: warm.length,
      coldReadyMs: median(cold.map(r => r.readyMs)), warmReadyMs: median(warm.map(r => r.readyMs)),
      readyMs: median(rows.map(r => r.readyMs)), clickToFrameMs: median(rows.map(r => r.inputMs)),
      rafP50Ms: median(rows.map(r => r.raf.p50Ms)), rafP95Ms: median(rows.map(r => r.raf.p95Ms)),
      jsHeapMiB: median(rows.map(r => r.heapBytes / 1048576)),
      recordings: paired.length, beforeFps: median(paired.map(r => r.raf.fps)),
      duringFps: median(paired.map(r => r.recordingRaf.fps)),
      lossPercent: median(paired.map(r => r.recordingLossPercent)),
      recordingHeapMiB: median(paired.map(r => r.recordingHeapBytes / 1048576)),
      warmVisitsWithCacheHitsAtReady: warm.filter(r => r.cachedAtReady > 0).length,
    };
  };
  const groups=[];
  for (const [width,height] of data.viewports) for (const id of data.ids) {
    const rows=collected.filter(r=>r.width===width&&r.height===height&&r.id===id);
    if(rows.length) groups.push({width,height,id,...aggregate(rows)});
  }
  const result = {
    complete: data.valid === true && collected.length === data.viewports.length * data.ids.length * data.repeats * 2,
    browser: data.browser, uniqueIndexHashes: [...new Set(collected.map(r=>r.indexSha256))],
    interpretation: "All timing, FPS and memory columns are medians of the indicated runs. RAF P50 and P95 are medians of per-visit quantiles. Loss is the median paired percentage, not a ratio of medians. Negative loss denotes a faster recording interval under variable load. No synthetic timings substituted.",
    constraints: data.notes, overall: aggregate(collected), byLab: data.ids.map(id=>({ id, ...aggregate(collected.filter(r=>r.id===id)) })),
    groups,
  };
  writeFileSync(join(out,"summary.json"),JSON.stringify(result,null,2)+"\n");
  if(groups.length) {
    const header=Object.keys(groups[0]);
    const lines=[header.join(","),...groups.map(row => header.map(k=>row[k]??"").join(","))];
    writeFileSync(join(out,"summary.csv"),lines.join("\n")+"\n");
  }
}
if (targets.includes("--summary")) {
  summarize(JSON.parse(readFileSync(join(out,"results.json"),"utf8")));
  process.exit(0);
}
const browser = await chromium.launch({headless:true,args:[
  "--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader",
  "--enable-webgl","--enable-precise-memory-info","--disable-background-networking",
]});
const summary = {
  browser: browser.version(), repeats: reps, ids, viewports, notes: [
    "Desktop headless Chromium, DPR 1, shared CPU and software WebGL. CSS viewports only. No GPU, mobile hardware or real network claim.",
    "Cold = empty browser context. Warm = same context and page after about:blank. Playwright interception may affect HTTP caching. See cache hits and transfer bytes.",
    "readyMs = navigation start to visible lab canvas plus a hit-testable Guide button at a frame boundary. It is not a visual fidelity test.",
    "inputMs = browser-trusted Guide click event timestamp to first animation-frame callback observing the open dialog. Not physical latency or INP.",
    "RAF intervals are callback cadence, not displayed GPU frames. Quantiles use nearest rank. A short sample with few callbacks is descriptive only.",
    "JS heap from Chromium Runtime.getHeapUsage, not total process or graphics memory. No forced GC.",
    "On warm visits the built-in canvas recorder runs with its dialog closed, after the same-page baseline. Positive loss means fewer callbacks per second. Negative values are retained.",
    "Recording uses the native video-only lab panel. The recorder FPS cap is not used as a proxy for callback frequency.",
  ], rows: [],
};
const write = () => writeFileSync(join(out,"results.json"),JSON.stringify(summary,null,2) + "\n");
const round = n => Number(n.toFixed(3));
const quantile = (list,q) => [...list].sort((a,b)=>a-b)[Math.ceil(q * list.length)-1];
function describe(intervals) {
  assert(intervals.length && intervals.every(n=>n>0));
  const elapsed = intervals.reduce((a,b)=>a+b,0);
  return { n:intervals.length, durationMs:round(elapsed), p50Ms:round(quantile(intervals,.5)),
    p95Ms:round(quantile(intervals,.95)), fps:round(intervals.length*1000/elapsed),
    deltasMs:intervals.map(round) };
}
async function sample(page) {
  return describe(await page.evaluate(async()=>{
    const frame = () => new Promise(r=>requestAnimationFrame(r));
    await frame();
    let prev = await frame();
    const first = prev, deltas = [];
    while (prev - first < 1000 || (deltas.length < 6 && prev-first < 3600)) {
      const next = await frame();
      if (next > prev) deltas.push(next-prev);
      prev = next;
    }
    return deltas;
  }));
}
async function measure(page, cdp, row) {
  const endpoint = "/experiments/" + row.id + "/run?labPrivate=1&embed=mcp-app&" +
    (row.dimension===2 ? "mcp.entryAngle=60&mcp.lengthM=1" : "mcp.showFlux=false&mcp.showField=false&mcp.q1=1&mcp.q2=-1");
  const response = await page.goto(base.origin+endpoint,{waitUntil:"domcontentloaded"});
  assert(response.ok(), "HTTP " + response.status());
  row.indexSha256 = createHash("sha256").update(await response.body()).digest("hex");
  const handle = await page.waitForFunction(()=>{
    const canvas=document.querySelector(".lab-live canvas"), btn=document.querySelector("[data-lab-guide]");
    if (!canvas || !btn || btn.disabled || !canvas.width || !canvas.height) return false;
    const box=canvas.getBoundingClientRect(), {left,top,width,height}=btn.getBoundingClientRect();
    const x=left+width/2, y=top+height/2;
    if (box.width<10 || box.height<10 || box.top>=innerHeight || box.left>=innerWidth ||
        box.bottom<=0 || box.right<=0 || !btn.contains(document.elementFromPoint(x,y))) return false;
    btn.addEventListener("click",e=>{
      window.__guideEvent={trusted:e.isTrusted, type:e.type, dispatched:e.timeStamp, start:performance.now()};
      const observe = () => {
        if (document.querySelector("dialog[open]")) window.__guideEvent.nextFrame=performance.now();
        else requestAnimationFrame(observe);
      };
      requestAnimationFrame(observe);
    },{once:true});
    const resources=performance.getEntriesByType("resource");
    return { readyMs:performance.now(), x,y, width:canvas.width,height:canvas.height,
      build:btn.closest("[data-esbiko-lab]")?.dataset.labBuild,
      transferBytes:resources.reduce((s,r)=>s+r.transferSize,0),
      cachedResources:resources.filter(r=>r.transferSize===0 && r.decodedBodySize>0 && r.name.startsWith(location.origin)).length };
  });
  const ready = await handle.jsonValue();
  row.readyMs = round(ready.readyMs);
  row.build = ready.build;
  row.canvas = [ready.width,ready.height];
  row.transferBytesAtReady = ready.transferBytes;
  row.cachedAtReady = ready.cachedResources;
  await page.mouse.click(ready.x,ready.y);
  const event = await (await page.waitForFunction(()=>window.__guideEvent?.nextFrame && window.__guideEvent)).jsonValue();
  assert(event.trusted);
  row.inputMs = round(event.nextFrame-event.dispatched);
  row.dispatchDelayMs = round(event.start-event.dispatched);
  row.simulationStart = await page.evaluate(()=>{
    document.querySelector("[data-lab-close]").click();
    const control = [...document.querySelectorAll(".lab-live button")].find(el=>
      !el.disabled && /^(SIMULATE|▶\s*Start|Start)$/i.test(el.innerText.trim().replace(/\s+/g," ")));
    if (control) control.click();
    return control?.innerText.trim() || "no start button";
  });
  if (row.dimension===3) {
    row.webgl = await page.evaluate(()=>{
      const gl=document.querySelector(".lab-live canvas").getContext("webgl2");
      if (!gl || gl.isContextLost()) return null;
      const ext=gl.getExtension("WEBGL_debug_renderer_info");
      return gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
    });
    assert(row.webgl, "missing WebGL 2 context");
  }
  row.raf=await sample(page);
  row.heapBytes=(await cdp.send("Runtime.getHeapUsage")).usedSize;
  if (row.mode==="warm") {
    try {
      await page.evaluate(()=>{
        document.querySelector("[data-lab-guide]").click();
        document.querySelector("[data-lab-capture]").click();
      });
      await page.waitForFunction(()=>document.querySelector('[data-testid="lab-capture-start"]:enabled'),null,{timeout:6000});
      await page.evaluate(()=>document.querySelector('[data-testid="lab-capture-start"]').click());
      await page.waitForFunction(()=>document.querySelector('[data-testid="lab-capture-stop"]'),null,{timeout:6000});
      await page.evaluate(()=>document.querySelector("[data-lab-close]").click());
      row.recordingRaf=await sample(page);
      row.recordingHeapBytes=(await cdp.send("Runtime.getHeapUsage")).usedSize;
      await page.evaluate(()=>{
        if (!document.querySelector(".lab-rec")) throw Error("recording interrupted");
        document.querySelector(".lab-rec").click();
        document.querySelector('[data-testid="lab-capture-stop"]').click();
      });
      await page.waitForFunction(()=>document.querySelector('[data-testid="lab-capture-video"]')?.videoWidth>0,null,{timeout:12000});
      row.recordingLossPercent=round((1-row.recordingRaf.fps/row.raf.fps)*100);
    } catch(err) {
      row.recordingError=String(err).slice(0,260);
    }
  }
  row.ok=!row.errors.length && !row.external.length;
}
async function pair(width,height,id,repeat) {
  const context = await browser.newContext({ viewport:{width,height}, deviceScaleFactor:1, serviceWorkers:"block" });
  const page=await context.newPage();
  const cdp=await context.newCDPSession(page);
  page.setDefaultTimeout(35000);
  let row;
  await page.route("**/*",r=>{
    const url=new URL(r.request().url());
    if (url.origin===base.origin || ["blob:","data:"].includes(url.protocol)) return r.continue();
    row?.external.push(url.hostname);
    return r.abort();
  });
  await page.routeWebSocket("**/*",socket=>socket.close());
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled",{cacheDisabled:false});
  page.on("pageerror",e=>row?.errors.push(e.message.slice(0,180)));
  page.on("response",r=>{if (r.status()>=400) row?.errors.push([new URL(r.url()).pathname,r.status()]);});
  try {
    for (const mode of ["cold","warm"]) {
      if (mode==="warm") await page.goto("about:blank");
      row={width,height,id,dimension:id===ids[0]?2:3,repeat,mode,external:[],errors:[],ok:false};
      try { await measure(page,cdp,row); }
      catch(e) {row.errors.push(String(e).slice(0,480));}
      summary.rows.push(row);
      write();
      console.log(width,row.dimension,repeat,mode,row.readyMs,row.inputMs,row.raf?.fps,row.recordingRaf?.fps,row.recordingError||row.errors[0]||"");
    }
  } finally { await context.close(); }
}
try {
  for(let r=1;r<=reps;r++)for(const [width,height] of viewports)for(const id of ids){
    if(targets.length && !targets.includes(String(width)) && !targets.includes(id))continue;
    await pair(width,height,id,r);
  }
  summary.passed=summary.rows.filter(r=>r.ok).length;
  summary.recorded=summary.rows.filter(r=>Number.isFinite(r.recordingLossPercent)).length;
  summary.valid=summary.rows.length>0 && summary.rows.every(r=>r.ok) && new Set(summary.rows.map(r=>r.build)).size===1 &&
    new Set(summary.rows.map(r=>r.indexSha256)).size===1;
  write();
  summarize(summary);
  if(!summary.valid)process.exitCode=1;
}finally{await browser.close()}
