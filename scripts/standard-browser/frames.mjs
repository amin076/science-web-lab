// Secondary diagnostic for canvases with discarded WebGL buffers. Captures the
// actual compositor output, including any overlays. No screenshots are stored.
import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const out=resolve(process.env.LAB_OUTPUT || "artifacts/standard-browser");
const summary=JSON.parse(readFileSync(resolve(out,"resolved.json"),"utf8"));
const origin=new URL(process.env.ESBIKO_TEST_BASE_URL || summary.source);
assert.equal(origin.protocol,"http:");
assert(["localhost","127.0.0.1","[::1]"].includes(origin.hostname));
const browser=await chromium.launch({headless:true,args:[
  "--enable-webgl","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--disable-dev-shm-usage","--mute-audio"
]});
const output={browser:browser.version(),query:summary.query,build:summary.build,
  scope:"Center of visible canvas through Chromium compositor, including any in-app overlays. Pixel variation alone does not establish correct graphics.",
  results:[]};
try {
  for(const row of summary.results) {
    const desktop=row.screens[0];
    if(!desktop || desktop.sample?.state==="color-variation" ||
      !desktop.canvasDimensions.some(([w,h])=>w>80&&h>55))continue;
    const entry={id:row.id,initial:desktop.sample?.state,errors:[],variation:false};
    output.results.push(entry);
    const page=await browser.newPage({viewport:{width:1280,height:800},serviceWorkers:"block",permissions:[]});
    const timer=setTimeout(()=>page.close().catch(()=>{}),100000);
    page.on("pageerror",e=>entry.errors.push(e.message.slice(0,120)));
    await page.route("**/*",r=>new URL(r.request().url()).origin===origin.origin?r.continue():r.abort());
    await page.routeWebSocket("**/*",ws=>ws.close());
    try {
      await page.goto(origin.origin+"/experiments/"+encodeURIComponent(row.id)+"/run"+summary.query,{waitUntil:"domcontentloaded",timeout:18000});
      await page.waitForFunction(()=>[...document.querySelectorAll(".lab-live canvas")].some(c=>c.clientWidth>80&&c.clientHeight>55),null,{timeout:11000});
      assert.equal(await page.locator("[data-esbiko-lab]").getAttribute("data-lab-build"),summary.build);
      // A new circuit starts with an empty grid. Exercise its actual renderer.
      if (row.id.endsWith(".circuits")) {
        await page.getByRole("button",{name:/Battery/}).first().click();
        await page.getByRole("button",{name:/Resistor/}).first().click();
        entry.added=["battery","resistor"];
      }
      await page.waitForTimeout(1200);
      const clip=await page.evaluate(()=>{
        const canvas=[...document.querySelectorAll(".lab-live canvas")].sort((a,b)=>b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight)[0];
        canvas.scrollIntoView({block:"center",inline:"nearest"});
        const b=canvas.getBoundingClientRect();
        const w=Math.min(innerWidth,b.right)-Math.max(0,b.left),h=Math.min(innerHeight,b.bottom)-Math.max(0,b.top);
        return {x:Math.floor(Math.max(0,b.left)+w*.15),y:Math.floor(Math.max(0,b.top)+h*.15),width:Math.floor(w*.7),height:Math.floor(h*.7)};
      });
      entry.clip=clip;
      for(const delay of [220,2300]){
        await page.waitForTimeout(delay);
        const image=await page.screenshot({clip,timeout:42000});
        const stats=await page.evaluate(async encoded=>{
          const bytes=Uint8Array.from(atob(encoded),ch=>ch.charCodeAt(0));
          const bitmap=await createImageBitmap(new Blob([bytes],{type:"image/png"}));
          const c=document.createElement("canvas");
          c.width=128;c.height=88;
          const ctx=c.getContext("2d");
          ctx.drawImage(bitmap,0,0,c.width,c.height);
          const {data}=ctx.getImageData(0,0,c.width,c.height);
          const colors=new Set();
          let max=0,min=255;
          for(let i=0;i<data.length;i+=4){
            const v=Math.max(data[i],data[i+1],data[i+2]);
            max=Math.max(max,v);min=Math.min(min,v);
            colors.add((data[i]<<16)|(data[i+1]<<8)|data[i+2]);
          }
          bitmap.close();
          return {min,max,colors:colors.size};
        },image.toString("base64"));
        entry.stats=stats;
        if(stats.colors>=5 && stats.max-stats.min>12){entry.variation=true;break}
      }
      if(!entry.variation||entry.errors.length)process.exitCode=1;
    } catch(e){
      entry.failure=e.message.slice(0,250);
      process.exitCode=1;
    } finally{
      clearTimeout(timer);
      await page.close().catch(()=>{});
      writeFileSync(resolve(out,"frames.json"),JSON.stringify(output,null,2)+"\n");
      console.log(row.id,entry.variation?"variation":"flag",entry.stats?.colors);
    }
  }
}finally{await browser.close()}
