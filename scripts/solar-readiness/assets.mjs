// On loopback only. Count calls to the actual GL implementation on the page.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";
const origin=new URL(process.env.ESBIKO_TEST_BASE_URL || "http://127.0.0.1:4173");
assert(origin.protocol==="http:" && ["localhost","127.0.0.1","[::1]"].includes(origin.hostname));
const report=[];
const browser=await chromium.launch({headless:true,
  args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--enable-webgl"]});
const simulations=["astronomy.space.earth-orbit-lab","physics.challenges.moon-lander",
  "physics.optics.lens-mirror-3d","physics.fluid-mechanics.archimedes-principle",
  "physics.thermodynamics.gas","physics.mechanics.gearbox-differential-3d",
  "astronomy.space.solar-system","earth-science.geology.plate-tectonics"];
try {
  for(const id of simulations) {
    if(process.argv.length>2&&!process.argv.slice(2).includes(id))continue;
    const page=await browser.newPage({viewport:{width:880,height:640}, serviceWorkers:"block"});
    const row={id,pass:false,errors:[],resources:[],blocked:[],failed:[]};
    report.push(row);
    try {
      page.on("pageerror",e=>row.errors.push(e.message.slice(0,200)));
      page.on("response",r=>{
        const u=new URL(r.url());
        if(u.origin===origin.origin && r.status()>=400)row.failed.push([r.status(),u.pathname]);
        if(u.pathname.includes("draco_") || u.pathname.endsWith(".glb")) row.resources.push([r.status(),u.pathname]);
      });
      await page.route("**/*",r=>{
        const u=new URL(r.request().url());
        if(u.origin===origin.origin)return r.continue();
        if(!row.blocked.includes(u.origin))row.blocked.push(u.origin);
        return r.abort();
      });
      await page.routeWebSocket("**/*",ws=>ws.close());
      await page.addInitScript(()=>{
        window.draws=0;
        window.decoded=0;
        window.workerErrors=[];
        window.Worker=class extends Worker {
          constructor(...args) {
            super(...args);
            this.addEventListener("message",({data})=>{
              if (data?.type==="decode" && data.geometry?.attributes?.some(a=>a.array?.length>0))
                window.decoded++;
              if (data?.type==="error") window.workerErrors.push(data.error);
            });
            this.addEventListener("error",e=>window.workerErrors.push(e.message));
          }
        };
        for(const name of ["drawElements","drawArrays","drawElementsInstanced","drawArraysInstanced"]) {
          const fn=WebGL2RenderingContext.prototype[name];
          WebGL2RenderingContext.prototype[name]=function(...args){
            const result=fn.apply(this,args);
            if (this.canvas?.isConnected && !this.isContextLost()) window.draws++;
            return result;
          };
        }
      });
      const path="/experiments/"+id+"/run?embed=mcp-app";
      await page.goto(new URL(path,origin).href,{waitUntil:"domcontentloaded",timeout:60000});
      await page.waitForFunction(()=>window.draws>3 && document.querySelector("canvas"),undefined,{timeout:60000});
      const draco=id.includes("earth-orbit")||id.includes("moon-lander");
      if(draco)await page.waitForFunction(()=>window.decoded>0 || window.workerErrors.length>0,undefined,{timeout:25000});
      await page.waitForTimeout(1250);
      row.screen=await page.evaluate(()=>({draws:window.draws,decoded:window.decoded,workerErrors:window.workerErrors,canvases:[...document.querySelectorAll("canvas")].map(c=>[c.clientWidth,c.clientHeight]),body:document.body.innerText.slice(0,140)}));
      if(id.includes("plate-tectonics")){
        await page.setViewportSize({width:390,height:844});
        await page.waitForFunction(()=>{
          const c=document.querySelector("canvas");
          return c?.clientWidth>200 && c.clientHeight>180 && c.clientWidth<420;
        },undefined,{timeout:40000});
        row.mobile=await page.locator("canvas").first().boundingBox();
      }
      assert(row.screen.draws>3&&row.screen.canvases.length>0);
      assert.deepEqual(row.screen.workerErrors,[]);
      if(draco)assert(row.screen.decoded>0);
      assert(!row.blocked.some(s=>/gstatic|jsdelivr|githack|polyhaven/.test(s)));
      assert.deepEqual(row.failed,[]);
      assert.deepEqual(row.errors,[]);
      row.pass=true;
    } catch(e) {
      row.error=e.message.slice(0,300);
      row.body=await page.locator("body").innerText({timeout:2000}).then(s=>s.slice(-250)).catch(()=>"");
      process.exitCode=1;
    } finally {
      console.log(id,row.pass,row.error||"");
      if (process.env.ASSET_REPORT)writeFileSync(process.env.ASSET_REPORT,JSON.stringify(report,null,2)+"\n");
      await page.close();
    }
  }
  assert(report.length);
} finally{await browser.close();}
