// Check the first request at registration. Do not delay, inject a fake
// camera, retry the command or use an asynchronous waitForFunction predicate.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";
const base = new URL(process.env.ESBIKO_TEST_BASE_URL || "http://127.0.0.1:4173");
assert(base.protocol==="http:" && ["localhost","127.0.0.1","[::1]"].includes(base.hostname));
const baseline=process.argv.includes("--baseline");
const rounds=Number(process.env.SOLAR_ROUNDS || 1);
assert(Number.isSafeInteger(rounds)&&rounds>=1&&rounds<=10);
const browser=await chromium.launch({headless:true,
  args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--enable-webgl"]});
const report={browser:browser.version(),baseline,rounds,cases:[]};
try {
  const blank=await browser.newPage();
  const handle=await blank.waitForFunction(async()=> {
    window.attempt=(window.attempt || 0)+1;
    return window.attempt>=2;
  }, undefined,{timeout:5000});
  report.asyncPredicateProbe={value:await handle.jsonValue(),attempts:await blank.evaluate(()=>window.attempt)};
  await blank.close();
  for(let trial=1;trial<=rounds;trial++) for(const suffix of ["","-v2"]) {
    const id="astronomy.space.solar-system"+suffix;
    const page=await browser.newPage({viewport:{width:860,height:640},serviceWorkers:"block"});
    const row={id,trial,pass:false,errors:[],localFailures:[]};
    report.cases.push(row);
    try {
      page.on("pageerror",e=>row.errors.push(e.message.slice(0,250)));
      page.on("response",r=>{if(r.status()>=400&&new URL(r.url()).origin===base.origin)row.localFailures.push(r.status());});
      await page.route("**/*",r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());
      await page.routeWebSocket("**/*",ws=>ws.close());
      await page.addInitScript(()=>{
        const tools=new Map();
        window.invoke=async (name,args={})=>JSON.parse(await tools.get(name).execute(args));
        window.registrationEvents=[];
        Object.defineProperty(document,"modelContext",{configurable:true,value:{
          async registerTool(tool,{signal}={}) {
            tools.set(tool.name,tool);
            signal?.addEventListener("abort",()=>{if(tools.get(tool.name)===tool)tools.delete(tool.name);});
            if(tool.name!=="control_solar_system_camera")return;
            const event={startMs:performance.now(),done:false};
            window.registrationEvents.push(event);
            window.invoke(tool.name,{action:"read"}).then(result=>{
              event.durationMs=performance.now()-event.startMs;
              event.result=result;
              event.done=true;
            });
          }
        }});
        window.hasPlayback=()=>tools.has("set_solar_system_playback");
      });
      const url=new URL("/experiments/"+id+"/run?embed=mcp-app&mcp.speed=0&mcp.scaleMode=realistic&mcp.focusTarget=system&mcp.showTrails=false&mcp.showStars=false&mcp.showOrbits=false&mcp.showLabels=false",base);
      await page.goto(url.href,{waitUntil:"domcontentloaded",timeout:60000});
      await page.waitForFunction(()=>window.registrationEvents?.[0]?.done && window.hasPlayback(),undefined,{timeout:65000});
      row.events=await page.evaluate(()=>window.registrationEvents);
      const first=row.events[0].result;
      if (baseline) {
        row.pass=first.ok || first.error?.message==="Camera controller is not ready";
      } else {
        assert(first.ok && first.data.distance>0,JSON.stringify(first));
        const observation=await page.evaluate(async()=>{
          const readCamera=()=>window.invoke("control_solar_system_camera",{action:"read"});
          const paused=await window.invoke("set_solar_system_playback",{action:"pause"});
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
          const state=await window.invoke("get_solar_system_state");
          const read=await readCamera();
          const zoom=await window.invoke("control_solar_system_camera",{action:"zoom",factor:1.5});
          const after=await readCamera();
          const canvas=document.querySelector('[data-agent-surface="solar-system-stage"] canvas');
          const gl=canvas?.getContext("webgl2");
          return {paused:paused.ok && state.ok && state.data.running===false,
            simulationId:state.data?.simulationId,status:state.data?.cameraStatus,
            read,zoom,after,registrations:window.registrationEvents.length,
            live:!!gl && !gl.isContextLost(),engine:canvas?.dataset?.engine};
        });
        row.observation=observation;
        assert.equal(observation.simulationId,id);
        assert(observation.paused && observation.live && observation.engine.includes("three.js"));
        assert.equal(observation.status.state,"ready");
        assert(observation.read.ok && observation.zoom.ok && observation.after.ok);
        const d=observation.read.data.distance;
        assert(Math.abs(observation.zoom.data.distance/d-1/1.5)<1e-6);
        assert(Math.abs(observation.after.data.distance/d-1/1.5)<1e-6);
        assert.deepEqual(row.errors,[]);
        assert.deepEqual(row.localFailures,[]);
        row.pass=true;
      }
    } catch(e) {row.error=e.message.slice(0,500);}
    finally {
      if(!row.pass)process.exitCode=1;
      console.log(row.id,row.trial,row.pass,row.events?.[0]?.result?.ok,row.events?.[0]?.durationMs,row.error||"");
      if(process.env.SOLAR_REPORT)writeFileSync(process.env.SOLAR_REPORT,JSON.stringify(report,null,2)+"\n");
      await page.close();
    }
  }
} finally {await browser.close();}
