// Run against a local build only. The real widget and HTTP handler share the
// in-memory storage fixture. Observations are client reports, not screenshots.
import assert from "node:assert/strict";
import {mkdirSync,writeFileSync} from "node:fs";
import {resolve} from "node:path";
import {chromium} from "playwright";
import {service} from "./session-fixture.mjs";
import {liveSpecs} from "../functions/control/liveAdapter.mjs";
import {GENERIC_SIMULATION_WIDGET_HTML as shell} from "../functions/mcp/simulationWidget.mjs";
import {getSimulationProfile} from "../functions/mcp/simulationRegistry.mjs";
const {handleControlHttp}=await import("../functions/control/http.mjs");
import {createRequire} from "node:module";
import {SESSION_ACTION_TO_TOOL} from "../functions/mcp/sessionToolContract.mjs";
const {createServer}=await import("../functions/mcp/transport.mjs");
const require=createRequire(import.meta.url);
const {createMcpHandler}=await import(require.resolve("@modelcontextprotocol/server",{paths:["./functions"]}));
const handler=createMcpHandler(()=>createServer(service));
let count=0;
async function call(name,args={}){
 const id=++count;
 const response=await handler.fetch(new Request("http://localhost/mcp",{method:"POST",
  headers:{"Content-Type":"application/json",Accept:"application/json, text/event-stream"},
  body:JSON.stringify({jsonrpc:"2.0",id,method:"tools/call",params:{name,arguments:args}})}));
 const body=await response.text();
 const message=response.headers.get("content-type").includes("event-stream")
   ?body.split("\n").filter(l=>l.startsWith("data:")).map(l=>JSON.parse(l.slice(5))).find(r=>r.id===id)
   :JSON.parse(body);
 assert.ok(message.result&&!message.result.isError,"Failed "+name+": "+(message.result?.content?.[0]?.text??message.error?.message));
 return message.result.structuredContent;
}
const base=process.env.BASE_URL??"http://127.0.0.1:4173";
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base));
const out=resolve(process.env.LAB_OUTPUT??"artifacts/live-native");
// LAB_NUMERICAL=1 runs three browser-engine examples. LAB_SPRING=1
// exercises the full React client against the same server state as MCP.
const springAudit=process.env.LAB_SPRING==="1";
const numerical=process.env.LAB_NUMERICAL==="1";
// Read the actual three-dimensional camera panel. An accepted target alone
// cannot catch a local tracking controller taking the view back.
const orbitAudit=process.env.LAB_ORBIT==="1";
const ids=springAudit?["physics.mechanics.spring-mass"]:orbitAudit?Object.keys(liveSpecs).filter(id=>service.getControlDescriptor(id).cameraMode==="orbit"):numerical?["physics.electricity.circuits",
  "physics.acoustics.doppler","physics.electricity.coulomb-law-2d"]:
  process.argv.length>2?[...new Set(process.argv.slice(2))]:Object.keys(liveSpecs);
for(const id of ids)assert(springAudit||Object.hasOwn(liveSpecs,id),"Unknown live lab: "+id);
mkdirSync(out,{recursive:true});
const timeout=Number(process.env.LAB_TIMEOUT_MS)||65000;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const browser=await chromium.launch({args:["--mute-audio","--use-gl=angle","--use-angle=swiftshader",
  "--enable-unsafe-swiftshader","--ignore-gpu-blocklist"]});
const results=[];
async function audit(id){
  const spec=liveSpecs[id];
  const probe=springAudit?{mass:2,k:30,displacement:2,velocity:0,damping:0}:id==="physics.electricity.circuits"?{componentType:"ground"}:spec.probe;
  const result={id,...(numerical?{numerical}: {probe}),pass:false,stages:[],errors:[],reads:0,reports:0,blocked:0};
  const started=Date.now();
  let page,credentials,stage="create";
  const clean=value=>String(value).replaceAll(credentials?.token??"[token]","[redacted]")
    .replaceAll(credentials?.sessionId??"[sessionId]","[session]").slice(0,600);
  const fail=err=>result.errors.push(clean(err.message||err));
  try{
    const created=await call("create_simulation_session",{simulationId:id});
    const {sessionId,token}=created.remoteSession;
    credentials={sessionId,token};
    const profile=getSimulationProfile(id);
    const target={...created,simulation:{...profile,runUrl:base+profile.route+"?labPrivate=1"},remoteSession:credentials};
    page=await browser.newPage({serviceWorkers:"block",viewport:{width:960,height:660}});
    page.on("pageerror",fail);
    page.on("crash",()=>fail("Renderer crashed"));
    await page.route("**/*",async route=>{
      try{
        const req=route.request(),u=new URL(req.url());
        if(u.href.includes(token))throw Error("Credential leaked in URL");
        if(u.origin!==base){result.blocked++;return await route.abort()}
        if(u.pathname==="/session-shell"&&springAudit){
          // This tests the full lab directly, independent of the compact MCP panel.
          const url=new URL(target.simulation.runUrl);
          url.searchParams.set("remoteSessionId",sessionId);
          url.searchParams.set("embed","mcp-app");
          const message={type:"esbiko-control-session-v1",...credentials};
          const body=`<iframe width="920" height="620" src="${url.href}"></iframe>
            <script>const frame=document.querySelector("iframe");
            const timer=setInterval(()=>frame.contentWindow.postMessage(${JSON.stringify(message)},location.origin),250);
            window.addEventListener("message",e=>{
              if(e.source===frame.contentWindow&&e.data?.type==="esbiko-control-attached-v1")clearInterval(timer);
            });</script>`;
          return await route.fulfill({contentType:"text/html",body});
        }
        if(u.pathname==="/session-shell")return await route.fulfill({
          contentType:"text/html",body:shell.replace("<script>",()=>"<script>window.openai={toolOutput:"+JSON.stringify(target)+"};")
        });
        if(!u.pathname.startsWith("/api/v1/control/"))return await route.continue();
        const headers=req.headers();
        if(headers["x-esbiko-control-token"]!==token)throw Error("Unexpected credential header");
        const method=req.method();
        let status=200,json;
        await handleControlHttp({method,path:u.pathname,body:method==="POST"?req.postDataJSON():null,
          query:Object.fromEntries(u.searchParams),
          get:key=>key==="Origin"?"https://www.esbiko.com":headers[key.toLowerCase()]},{
          set(){},status(n){status=n;return this},json(data){json=data}
        });
        if(method==="GET")result.reads++;else result.reports++;
        if(status>=400)fail("HTTP "+status+" "+(json?.message||json?.error||""));
        await route.fulfill({status,json}).catch(()=>{});
      }catch(err){
        if(!page.isClosed())fail(err);
        await route.abort().catch(()=>{});
      }
    });
    stage="mount";
    await page.goto(base+"/session-shell",{waitUntil:"domcontentloaded",timeout});
    let revision=0;
    async function observe(action,options={}){
      stage=action;
      const start=Date.now();
      if(action!=="initialize"){
        const response=await call(SESSION_ACTION_TO_TOOL[action],{...credentials,...options,expectedRevision:revision,requestId:crypto.randomUUID()});
        if(!springAudit){
          assert.equal(response.result.delivery,"pending");
          assert.equal(response.result.state,null);
        }
        revision++;
      }
      while(Date.now()-start<timeout){
        if(result.errors.length)throw Error("Browser or bridge error");
        const report=await service.readControlSession(credentials);
        assert.equal(report.revision,revision);
        if(report.delivery==="failed")throw Error("Rejected by browser: "+JSON.stringify(report.failure));
        if(springAudit && report.view?.revision===revision){
          const mcp=await call("read_simulation_session",credentials);
          assert.equal(mcp.execution,"server");
          assert.deepEqual(mcp.state,report.state);
          const lab=page.frameLocator("iframe").locator('[data-session-revision="'+revision+'"]');
          await lab.waitFor({state:"visible",timeout});
          const state=await lab.evaluate(el=>({...el.dataset}));
          assert.equal(Number(state.sessionTime),mcp.elapsedSeconds);
          assert.equal(state.running,String(mcp.running));
          assert.equal(Number(state.displacement),mcp.parameters.displacement);
          assert.equal(Number(state.velocity),mcp.parameters.velocity);
          result.stages.push({action,revision,ms:Date.now()-start,running:mcp.running,
            elapsedSeconds:mcp.elapsedSeconds,parameters:mcp.parameters,build:report.view.build,camera:mcp.camera});
          return mcp;
        }
        if(report.delivery==="observed"){
          const mcp=await call("read_simulation_session",credentials);
          assert.equal(mcp.revision,revision);
          assert.equal(mcp.delivery,"observed");
          assert.equal(report.view?.revision,revision);
          assert.equal(report.simulationId,id);
          assert(report.state&&report.state.parameters);
          const {parameters,running,elapsedSeconds,...values}=report.state;
          result.stages.push({action,revision,ms:Date.now()-start,running,elapsedSeconds,
            parameters,values,build:report.view.build,camera:report.camera});
          if(spec.playback)assert.equal(running,action==="play","Unexpected playback state at "+stage);
          return report;
        }
        await wait(120);
      }
      throw Error("No observed revision "+revision+" within "+timeout+" ms");
    }
    const first=await observe("initialize");
    const frame=page.frames().find(f=>f.url().includes("/experiments/"));
    assert(frame&&!frame.url().includes(token),"Missing private lab frame");
    if(springAudit){
      assert.equal(first.running,false);
      const changed=await observe("configure",{parameters:probe});
      assert.equal(changed.state.acceleration,-30);
      assert.equal(changed.state.energyJ,60);
      assert.equal((await observe("play")).running,true);
      const moved=await observe("advance",{seconds:0.25});
      const paused=await observe("pause");
      assert.equal(paused.running,false);
      assert.equal(paused.elapsedSeconds,.25);
      assert.deepEqual(paused.parameters,moved.parameters);
      const w=Math.sqrt(15);
      assert(Math.abs(paused.parameters.displacement-2*Math.cos(w/4))<1e-10);
      assert(Math.abs(paused.parameters.velocity+2*w*Math.sin(w/4))<1e-10);
      await observe("set_camera",{camera:{zoom:1.5,x:.5}});
      assert(await frame.locator(".lab-live").evaluate(el=>el.style.transform.includes("scale(1.5)")));
      await observe("set_camera",{camera:{zoom:1}});
      await frame.locator("[data-spring-step]").click();
      revision++;
      await frame.locator('[data-session-revision="'+revision+'"]').waitFor({timeout});
      const step=await call("read_simulation_session",credentials);
      assert.equal(step.revision,revision);
      assert(Math.abs(step.elapsedSeconds-.25-1/60)<1e-10);
      result.localStepSeconds=step.elapsedSeconds;
    }else if(orbitAudit){
      await frame.locator("[data-lab-guide]").click({timeout});
      await frame.locator("[data-lab-view]").click({timeout});
      const panel=frame.locator('[data-testid="lab-camera-controls"]');
      await panel.scrollIntoViewIfNeeded();
      const read=async()=>{
        const str=await panel.textContent();
        const pos=str.match(/Position \(([^)]+)\)/);
        const dist=str.match(/Distance ([\d.e+-]+)/);
        return pos&&dist?{position:pos[1],distance:Number(dist[1])}:null;
      };
      async function until(pred){
        const start=Date.now();
        while(Date.now()-start<timeout){
          const state=await read();
          if(state&&pred(state))return state;
          await wait(400);
        }
        throw Error("No measured view change before deadline");
      }
      stage="view-init";
      result.before=await until(a=>a.distance>0);
      await observe("set_camera",{camera:{yawDegrees:35,zoom:1.3,durationSeconds:0}});
      result.after=await until(a=>a.position!==result.before.position);
      await wait(1500);
      result.holdStart=await read();
      await wait(1800);
      result.holdEnd=await read();
      assert.notEqual(result.holdEnd.position,result.before.position);
      assert.deepEqual(result.holdEnd,result.holdStart,"Automatic tracking reclaimed the camera");
      await observe("set_camera",{camera:{yawDegrees:10,zoom:1.04,durationSeconds:0}});
      result.second=await until(a=>a.position!==result.holdEnd.position);
      const ratio=result.holdEnd.distance/result.second.distance;
      assert(Math.abs(ratio-1.04/1.3)<.003,"Incorrect zoom "+ratio);
      if(spec.autoFollow){
        const release=id==="astronomy.space.earth-orbit-lab"
          ? await observe("configure",{parameters:{focusTarget:"moon"}})
          : await observe("reset");
        assert.equal(release.camera.zoom,1);
        result.tracking=await until(a=>a.position!==result.second.position);
      }
    }else if(numerical){
      const config=parameters=>observe('configure',{parameters});
      const advance=async()=> (await observe('advance',{seconds:.25})).state;
      function check(actual,expected,tolerance){
        (result.checks??=[]).push({actual,expected,tolerance});
        assert(Number.isFinite(actual)&&Math.abs(actual-expected)<tolerance,'Incorrect '+actual+' expected '+expected);
      }
      if(id.endsWith('circuits')){
        await config({componentType:'ground'});
        await config({componentType:'battery',voltage:9});
        await config({componentType:'resistor',resistance:1000});
        const wire=(partIndex,fromTerminal,toIndex,toTerminal)=>config({operation:'connect',partIndex,fromTerminal,toIndex,toTerminal});
        await wire(1,'left',0,'left');
        await wire(1,'right',2,'right');
        await wire(2,'left',0,'left');
        // CircuitUtils models the battery as a Thevenin source with 1 ohm in series.
        const a=await advance();
        assert(a.results.isComplete);
        check(Math.abs(a.results.components[2].current),9/(1000+1),1e-9);
        await config({operation:'update',partIndex:2,resistance:2000});
        const b=await advance();
        check(Math.abs(b.results.components[2].current),9/(2000+1),1e-9);
      }else if(id.endsWith('doppler')){
        const data=(await config({motion:"approaching",sourceSpeedMps:60,emittedFrequencyHz:440})).state;
        check(data.sources[0].observedFrequencyHz,440*343/283,.005);
        const data2=(await config({motion:'receding',sourceSpeedMps:60})).state;
        check(data2.sources[0].observedFrequencyHz,440*343/403,.005);
      }else if(id.endsWith('coulomb-law-2d')){
        const data=(await config({q1:2,q2:-3,x1:0,y1:0,x2:2,y2:0})).state;
        check(data.force.newtons,0.013485,1e-9);
        const b=(await config({x2:4})).state;
        check(b.force.newtons,0.013485/4,1e-9);
      }
      assert(result.checks.length>=2);
    }else{
      const changed=await observe("configure",{parameters:probe});
      for(const [key,value] of Object.entries(probe)){
        assert.deepEqual(changed.state.parameters[key],value,"Incorrect readback of "+key);
      }
      result.probeChanged=Object.keys(probe).some(key=>first.state.parameters[key]!==changed.state.parameters[key]);
      assert(result.probeChanged,"Probe must change a real input");
      if(spec.advance){
        const advanced=await observe("advance",{seconds:0.25});
        const delta=advanced.state.elapsedSeconds-changed.state.elapsedSeconds;
        assert(Math.abs(delta-.25)<1e-6,"Incorrect time delta "+delta);
        const stepped=await observe("step");
        assert(Math.abs(stepped.state.elapsedSeconds-advanced.state.elapsedSeconds-1/60)<1e-6,"Wrong step");
        result.advanced=true;
      }
      if(spec.playback){await observe("play");await wait(250);await observe("pause")}
      if(spec.playback){
        const samples=await call("get_simulation_trajectory",{...credentials,limit:3});
        assert(samples.result.points.length>0&&samples.result.points.length<=3);
        result.samples=samples.result.points.length;
      }
      if(service.getControlDescriptor(id).commands.includes("set_camera")){
        if(service.getControlDescriptor(id).cameraMode==="plane"){
          const zoomed=await observe("set_camera",{camera:{zoom:1.5,x:.5}});
          assert.equal(zoomed.state.planeView.zoom,1.5);
          assert(zoomed.state.planeView.x>0);
          assert(await frame.locator(".lab-live").evaluate(el=>el.style.transform.includes("scale(1.5)")));
          const fit=await observe("set_camera",{camera:{zoom:1}});
          assert.equal(fit.state.planeView.zoom,1);
        }else{
          const view=await observe("set_camera",{camera:{yawDegrees:20,zoom:1.1}});
          assert.equal(view.camera?.yawDegrees,20);
        }
      }
    }
    await observe("reset");
    result.pass=true;
  }catch(err){result.failedStage=stage;fail(err)}
  finally{
    if(page)await page.close().catch(fail);
    if(credentials)await call("close_simulation_session",credentials).catch(fail);
    if(result.errors.length)result.pass=false;
    result.ms=Date.now()-started;
  }
  // Never persist session credentials, request bodies or URLs.
  const sanitized=JSON.stringify(result,(k,v)=>/^(token|sessionId|url|credential|secret)$/i.test(k)
    ? undefined : typeof v==="string"?clean(v):v,2);
  writeFileSync(resolve(out,id+".json"),sanitized);
  return JSON.parse(sanitized);
}
try{
  for(const id of ids){
    console.log("Starting",id);const row=await audit(id);
    results.push(row);
    console.log(id,row.pass?"PASS":"FAIL "+row.failedStage+" "+row.errors.join("; ").slice(0,300),row.ms+"ms");
    writeFileSync(resolve(out,"results.json"),JSON.stringify({planned:ids.length,
      passed:results.filter(r=>r.pass).length,results},null,2));
  }
  if(results.some(r=>!r.pass))process.exitCode=1;
}finally{await browser.close()}
