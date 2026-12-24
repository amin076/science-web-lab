// Targeted reachability regressions. Run locally against a disposable build.
// Includes actual Chromium touch input, with no access to a user account.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync,writeFileSync } from "node:fs";
import { resolve } from "node:path";

const origin = new URL(process.env.ESBIKO_TEST_BASE_URL || "http://127.0.0.1:4173");
assert.equal(origin.protocol,"http:");
assert(["localhost","127.0.0.1","[::1]"].includes(origin.hostname));
const out=resolve(process.env.LAB_OUTPUT || "artifacts/standard-browser");
mkdirSync(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:["--mute-audio","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const query=process.argv.includes("--standalone")?"?labPrivate=1":"?embed=mcp-app";
const result={browser:browser.version(),query,viewport:{width:390,height:844},probes:[]};

async function touch(locator,entry) {
  const target=locator.first();
  await target.waitFor({state:"visible"});
  await target.evaluate(el=>el.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"}));
  const position=await target.evaluate(el=>{
    const b=el.getBoundingClientRect();
    const x=b.left+b.width/2,y=b.top+b.height/2;
    const hit=document.elementFromPoint(x,y);
    return {label:el.getAttribute("aria-label")||el.textContent.trim(),x,y,
      centreInside:x>0 && x<innerWidth && y>0 && y<innerHeight,topmost:el===hit||el.contains(hit)};
  });
  entry.taps.push(position);
  await target.tap({timeout:3300});
}

const tests=[
  ["evolution-of-life",async(page,entry)=>{
    const stages=page.locator(".timeline-event");
    await stages.first().waitFor();
    entry.count=await stages.count();
    entry.geometry=await stages.evaluateAll(elements=>elements.map(el=>{
      const b=el.getBoundingClientRect();
      return [Math.round(b.left),Math.round(b.right)];
    }));
    assert(entry.count>2);
    await touch(stages.last(),entry);
    assert.equal(await stages.last().getAttribute("data-active"),"true");
    await touch(stages.first(),entry);
    assert.equal(await stages.first().getAttribute("data-active"),"true");
    assert(entry.geometry.every(([x,X])=>x>=-1 && X<=result.viewport.width+1),"Horizontal stage targets outside viewport");
    entry.scroll=[];
    for(const width of [360,600,900,1440]){
      await page.setViewportSize({width,height:550});
      const data=await page.locator(".timeline-workspace").evaluate(el=>{
        const overflow=getComputedStyle(el).overflowY;
        el.scrollTop=el.scrollHeight;
        return {width:innerWidth,overflow,range:el.scrollTop,panels:[
          ".timeline-main",".timeline-bottom",".timeline-desktop-journeys",".timeline-desktop-hud"
        ].map(selector=>{
          const b=el.querySelector(".timeline-grid "+selector).getBoundingClientRect();
          return [b.top,b.bottom,b.width];
        })};
      });
      entry.scroll.push(data);
      assert.equal(data.overflow,"auto");
      assert(data.range>100,"No vertical scrolling range");
      if(width<=760)assert(data.panels.every(([top,bottom,w],i)=>
        w>0 && bottom>top && (!i || top>=data.panels[i-1][1]-1)),"Incorrect panel order");
    }
  }],
  ["physics.waves.surface-waves-double-slit",async(page,entry)=>{
    const surface=page.locator("canvas").first();
    await surface.waitFor();
    entry.waveArea=await surface.evaluate(el=>{
      const b=el.getBoundingClientRect();
      const scale=Math.min(b.width/el.width,b.height/el.height);
      return {box:[b.width,b.height],fittedWidth:el.width*scale,fittedHeight:el.height*scale};
    });
    assert(entry.waveArea.fittedWidth>=0.9*result.viewport.width,"Wave diagram should use the mobile viewport width");
    const button=label=>page.getByRole("button",{name:new RegExp("^"+label+"$","i")});
    await touch(button("Click"),entry);
    await touch(button("Reset"),entry);
    await touch(button("Pause"),entry);
    const pulse=async()=>{
      const point=await surface.evaluate(el=>{
        const r=el.getBoundingClientRect();
        const scale=Math.min(r.width/el.width,r.height/el.height);
        return {x:r.left+r.width/2+el.width*scale/4,y:r.top+r.height/2-el.height*scale/4};
      });
      const red=()=>surface.evaluate(el=>el.getContext("2d").getImageData(600,120,1,1).data[0]);
      const before=await red();
      await page.touchscreen.tap(point.x,point.y);
      await page.waitForFunction(()=>document.querySelector("canvas")?.getContext("2d")?.getImageData(600,120,1,1).data[0]>180,null,{timeout:3000});
      const after=await red();
      assert(after-before>100,"Expected a crest under the touch");
      return {...point,before,after};
    };
    entry.mobilePulse=await pulse();
    await page.setViewportSize({width:920,height:320});
    await touch(button("Reset"),entry);
    await touch(button("Pause"),entry);
    entry.letterboxedPulse=await pulse();
  }],
  ["physics.mechanics.projectile",async(page,entry)=>{
    const potential=page.getByRole("tab",{name:"Potential E",exact:true});
    await touch(potential,entry);
    assert.equal(await potential.getAttribute("aria-selected"),"true");
    await touch(page.getByRole("button",{name:"Clear Data",exact:true}),entry);
  }],
  ["earth-science.geology.plate-tectonics",async(page,entry)=>{
    const stage=page.locator("[data-esbiko-geology-stage] canvas").first();
    await stage.waitFor({state:"visible",timeout:22000});
    // The first 300 x 150 canvas is the browser default before the renderer measures the host.
    entry.beforeLayout=await stage.boundingBox();
    await page.waitForFunction(()=>{
      const canvas=document.querySelector("[data-esbiko-geology-stage] canvas");
      const b=canvas?.getBoundingClientRect();
      return b&&b.width>300&&b.height>265&&canvas.width>300;
    },null,{timeout:15000,polling:120});
    const b=await stage.boundingBox();
    entry.stage={width:b.width,height:b.height};
    assert(b.width>300 && b.height>265,"Narrow mobile geology stage");
  }]
];
try {
  for(const [id,probe] of tests) {
    const page=await browser.newPage({viewport:result.viewport,isMobile:true,hasTouch:true,deviceScaleFactor:1,serviceWorkers:"block",permissions:[]});
    page.setDefaultTimeout(12000);
    const entry={id,taps:[],errors:[],pass:false};
    result.probes.push(entry);
    page.on("pageerror",e=>entry.errors.push(e.message.slice(0,110)));
    await page.route("**/*",r=>new URL(r.request().url()).origin===origin.origin ? r.continue() : r.abort());
    await page.routeWebSocket("**/*",ws=>ws.close());
    try {
      await page.goto(origin.origin+"/experiments/"+id+"/run"+query,{waitUntil:"domcontentloaded",timeout:25000});
      await probe(page,entry);
      assert.deepEqual(entry.errors,[]);
      entry.pass=true;
    } catch(e) {
      entry.failure=e.message.slice(0,350);
      process.exitCode=1;
    } finally {
      console.log(id,entry.pass?"PASS":"FLAG",entry.failure||"");
      await page.close();
      writeFileSync(resolve(out,"mobile.json"),JSON.stringify(result,null,2)+"\n");
    }
  }
} finally {await browser.close();}
