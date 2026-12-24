import assert from "node:assert/strict";
import {createServer} from "vite";
import {chromium,webkit,firefox} from "playwright";
import {requireSimulationControlAdapter} from "../functions/control/adapterRegistry.mjs";

const id="astronomy.space.solar-system-v2";
const adapter=requireSimulationControlAdapter(id);
assert.throws(()=>adapter.create({epochDays:40000}));
const state=days=>adapter.expose(adapter.create({epochDays:days})).state;
const peri=state(0).positions.mercury;
const ap=state(44).positions.mercury;
assert.ok(Math.abs(Math.hypot(...ap)/Math.hypot(...peri)-1.205/.795)<1e-10);
assert.deepEqual(state(88).positions.mercury,peri);
const quarter=state(22).positions.mercury;
assert.ok(quarter[0]<-Math.hypot(...peri)*0.4,"Kepler motion must lead uniform anomaly at quarter period");
console.log("Solar V2 Kepler, period and validation PASS");

for(const [key,value] of Object.entries({VITE_FIREBASE_API_KEY:"test-only-not-a-credential",
  VITE_FIREBASE_PROJECT_ID:"demo-esbiko",VITE_FIREBASE_AUTH_DOMAIN:"demo-esbiko.firebaseapp.com",
  VITE_FIREBASE_APP_ID:"1:123:web:test"}))process.env[key]||=value;
const server=await createServer({server:{host:"127.0.0.1",port:4186,strictPort:true,hmr:false,watch:null},logLevel:"error"});
await server.listen();
const url=`http://127.0.0.1:4186/experiments/${id}/run?labPrivate=1&embed=mcp-app&mcp.focusTarget=earth&mcp.showTrails=false`;
try{
  for(const engine of [firefox,webkit,chromium]){
    const browser=await engine.launch(engine===chromium?{args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]}:{});
    try{
      const page=await browser.newPage({serviceWorkers:"block",viewport:{width:375,height:740}});
      // Software GPU contexts can stall after a resize. Keep real, actionable
      // clicks and all state assertions, with the same bound as first paint.
      page.setDefaultTimeout(90000);
      await page.route("**/*",route=>new URL(route.request().url()).origin===new URL(url).origin?route.continue():route.abort());
      const errors=[];
      page.on("pageerror",error=>{console.error(error.message);errors.push(error.message);});
      page.on("console",m=>{if(m.type()==="error"&&!m.text().includes("Failed to load resource"))console.log(m.text().slice(0,200));});
      await page.addInitScript(()=>{
        window.labTools={};
        Object.defineProperty(document,"modelContext",{configurable:true,value:{
          registerTool(tool,{signal}={}){window.labTools[tool.name]=tool;signal?.addEventListener("abort",()=>delete window.labTools[tool.name]);}
        }});
      });
      await page.goto(url,{waitUntil:"domcontentloaded",timeout:90000});
      // Resolve each asynchronous tool read before checking its value. A
      // Promise is truthy even while a lazy route has no controls or clock.
      const observed=async (predicate,label)=>{
        const deadline=Date.now()+90000;
        do{
          const data=await page.evaluate(async()=>{
            const tool=window.labTools?.get_solar_system_state;
            if(!tool)return null;
            return JSON.parse(await tool.execute({})).data??null;
          });
          if(data&&predicate(data))return data;
          await page.waitForTimeout(100);
        }while(Date.now()<deadline);
        throw Error("Solar observation timed out: "+label);
      };
      const ready=async()=>{
        await page.locator('[data-agent-action="pause"]').first().waitFor({state:"visible"});
        return observed(s=>s.positions?.earth && s.elapsedSeconds>0,"running orbit");
      };
      try{await ready()}catch(error){
        console.error(engine.name(),"startup",await page.evaluate(()=>({
          tools:Object.keys(window.labTools),controls:[...document.querySelectorAll("[data-agent-action]")].map(x=>x.dataset.agentAction),
          view:document.body.innerText.slice(0,420)
        })));
        throw error;
      }
      const fallback=!!(await page.locator("[data-orbit-map]").count());
      console.log(engine.name(),fallback?"2D":"3D","mounted");
      if(engine===chromium)assert.equal(fallback,false);
      const action=name=>page.locator(`[data-agent-action="${name}"]`).first().click();
      const read=()=>page.evaluate(async()=>{const tool=window.labTools.get_solar_system_state;if(!tool)throw Error(JSON.stringify([location.href,Object.keys(window.labTools),document.body.innerText.slice(0,550)]));return JSON.parse(await tool.execute({})).data;});
      await action("pause");
      await page.waitForTimeout(500);
      const paused=await read();
      assert.equal(paused.running,false);
      assert.equal(paused.simulationId,id);
      await page.waitForTimeout(350);
      assert.equal((await read()).phaseSeconds,paused.phaseSeconds);
      await page.locator("summary").filter({hasText:"Solar System V2"}).click();
      await page.locator('input[type="date"]').first().fill("2000-03-01");
      await observed(s=>s.epochDays===60,"epoch 60");
      await page.setViewportSize({width:844,height:390});
      await action("reset");
      await observed(s=>s.epochDays===0,"epoch 0");
      await action("play");
      await ready();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await page.reload({waitUntil:"load"});
      await page.waitForTimeout(1500);
      await ready();
      assert.equal((await read()).focusTarget,"earth");
      // Navigate within the same document to verify abort handlers remove WebMCP tools.
      await page.getByRole("button",{name:"Back to Lab",exact:true}).click();
      await page.waitForURL("**/experiments");
      await page.locator('[data-agent-surface="solar-system-stage"]').waitFor({state:"detached"});
      await page.waitForFunction(()=>!window.labTools.get_solar_system_state,null,{polling:100});
      console.log(engine.name(),"React unmount and WebMCP unregister PASS");
      if(engine===chromium){
        await page.evaluate(()=>{
          const getContext=HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext=function(type,...options){
            return type==="webgl2"?null:getContext.call(this,type,...options);
          };

        });
        await page.goBack();
        await ready();
        assert.ok(await page.locator('[data-orbit-map="2d"]').isVisible());
        console.log("2D fallback after React unmount and remount PASS");
      }
      assert.deepEqual(errors,[]);
      console.log(engine.name(),"pause, date, resize, reset, play and reload PASS");
    }finally{await browser.close();}
  }
}finally{await server.close();}
