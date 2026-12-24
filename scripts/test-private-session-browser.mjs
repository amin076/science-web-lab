import {chromium} from "playwright";
import {strict as assert} from "node:assert";
import {mkdirSync,writeFileSync} from "node:fs";
import {resolve} from "node:path";
import {service} from "./session-fixture.mjs";
import {GENERIC_SIMULATION_WIDGET_HTML as shell} from "../functions/mcp/simulationWidget.mjs";
import {getSimulationProfile} from "../functions/mcp/simulationRegistry.mjs";
const {handleControlHttp}=await import("../functions/control/http.mjs");
const base=process.env.BASE_URL??"http://127.0.0.1:4173";
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base));
const out=resolve(process.env.LAB_OUTPUT??"artifacts/private-session");
mkdirSync(out,{recursive:true});
const browser=await chromium.launch({args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"]});
const evidence=[];
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(test,label){
 for(let n=0;n<160;n++){if(await test())return;await pause(150)}
 throw Error("Timed out: "+label);
}
try{
 for(const id of ["physics.electricity.coulomb-law-3d","physics.mechanics.two-body-gravity","physics.mechanics.simple-pendulum"]){
  const name=id.split(".").at(-1);
  const session=await service.createControlSession(name==="coulomb-law-3d"?{showFlux:false}:{},id);
  const {sessionId,token}=session,credentials={sessionId,token};
  const model=()=>service.readControlSession(credentials);
  const command=async(action,options={})=>service.commandControlSession({...credentials,expectedRevision:(await model()).revision,
    request:{action,...options},requestId:crypto.randomUUID()});
  let reads=0,writes=0,receipts=0,lost=false;
  const page=await browser.newPage({serviceWorkers:"block",viewport:{width:1152,height:850}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  const target={simulation:{...getSimulationProfile(id),runUrl:base+getSimulationProfile(id).route+"?labPrivate=1"},remoteSession:credentials};
  await page.addInitScript(()=>{
   const tools=new Map();
   window.changeMass=async massKg=>JSON.parse(await tools.get("esbiko_pendulum_configure").execute({massKg}));
   window.probe=async n=>JSON.parse(await tools.get(n).execute({}));
   Object.defineProperty(document,"modelContext",{configurable:true,value:{async registerTool(tool,{signal}={}){
    tools.set(tool.name,tool);
    signal?.addEventListener("abort",()=>{if(tools.get(tool.name)===tool)tools.delete(tool.name)},{once:true});
   }}});
  });
  await page.route("**/*",async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin!==base)return route.abort();
   if(u.pathname==="/session-shell")return route.fulfill({contentType:"text/html",body:shell.replace("<script>","<script>window.openai={toolOutput:"+JSON.stringify(target)+"};")});
   if(!u.pathname.startsWith("/api/v1/control/"))return route.continue();
   assert(!u.href.includes(token));
   const headers=req.headers();
   assert.equal(headers["x-esbiko-control-token"],token);
   let status=200,json;
   const method=req.method();
   await handleControlHttp({method,path:u.pathname,body:method==="POST"?req.postDataJSON():null,query:Object.fromEntries(u.searchParams),
    get:key=>key==="Origin"?"https://www.esbiko.com":headers[key.toLowerCase()]},{
    set(){},status(n){status=n;return this},json(data){json=data}
   });
   if(method==="GET")reads++;
   else if(u.pathname.endsWith("/view"))receipts++;
   else {writes++;if(lost){lost=false;return route.abort("failed")}}
   return route.fulfill({status,json}).catch(()=>{});
  });
  await page.goto(base+"/session-shell",{waitUntil:"domcontentloaded"});
  const confirmed=async rev=>until(async()=> (await model()).view?.revision===rev,name+" report "+rev+" "+errors.join(","));
  await confirmed(0);console.log(name,"attached");
  const frame=page.frames().find(f=>f.url().includes("/experiments/"));
  assert(frame&&!frame.url().includes(token));
  const snap=async suffix=>{
   await pause(600);await page.screenshot({timeout:60000,path:resolve(out,name+"-"+suffix+".png")});
  };
  await snap("before");
  const times=[];
  const start=Date.now();
  if(name==="coulomb-law-3d"){
    await command("configure",{parameters:{q1:2,q2:-3,x1:0,x2:2,showFlux:false}});
    await confirmed(1);console.log(name,"model received");
    const node=frame.locator("[data-electrostatic-session]");
    await until(async()=>await node.getAttribute("data-revision")==="1","DOM state");
    const q=await frame.evaluate(()=>window.probe("esbiko_coulomb3d_get_state"));
    assert.equal(q.data.q2,-3);
    assert(Math.abs(q.data.force.newtons-.013485)<1e-12);
    assert.equal(q.data.force.direction,"attractive");
    assert(Math.abs(Number(await node.getAttribute("data-newtons"))-.013485)<1e-12);
    await snap("attract");
    await command("configure",{parameters:{x2:4,q2:3}});
    await confirmed(2);
    await until(async()=>await node.getAttribute("data-direction")==="repulsive","direction");
    assert(Math.abs(Number(await node.getAttribute("data-newtons"))-.00337125)<1e-12);
    await command("set_camera",{camera:{yawDegrees:20,zoom:1.1}});
    await confirmed(3);
  }else if(name==="two-body-gravity"){
    await command("configure",{parameters:{m1:200,m2:10,x2:8}});
    await command("advance",{seconds:.25});
    await confirmed(2);
    const node=frame.locator("[data-two-body-session]");
    await until(async()=>await node.getAttribute("data-revision")==="2","two-body state");
    assert.equal(await frame.getByRole("slider",{name:"Mass 2 (kg)"}).inputValue({timeout:4000}), "10",
      "The native range value must agree with the two-body model");
    assert.equal(Number(await node.getAttribute("data-time")),.25);
    assert((await node.textContent()).includes("7.532"));
  }else{
    await command("configure",{parameters:{lengthM:2,entryAngle:10}});
    await command("advance",{seconds:.25});
    await confirmed(2);
    const q=await frame.evaluate(()=>window.probe("esbiko_pendulum_get_state"));
    assert(Math.abs(q.data.thetaRadians-(await model()).state.theta)<1e-10);
    // Drop the reply after persistence. A read must follow, without a second write.
    lost=true;
    await frame.evaluate(async()=>window.changeMass(3));
    await confirmed(3);
    assert.equal(writes,1);
    assert.equal((await model()).parameters.massKg,3);
  }
  times.push(Date.now()-start);
  await snap("after");
  assert.deepEqual(errors,[]);
  const state=await model();
  evidence.push({id,revision:state.revision,view:state.view,reads,writes,receipts,durationMs:times[0],errors,
    measurement:state.state.forceOnFirstN??state.state.distanceMeters??state.state.theta});
  await page.close();
  await service.deleteControlSession(credentials);
  console.log(name,"verified",state.revision);
  writeFileSync(resolve(out,"observations.json"),JSON.stringify(evidence,null,2));
 }
}finally{await browser.close()}
