// Run after build-mcp-sdk-diagnostic.mjs. Exercise the actual bundled MCP App
// with a small postMessage host. Only Firestore persistence is substituted.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {chromium} from "playwright";
import {service} from "./session-fixture.mjs";
// Load the transport only once the isolated session fixture has installed storage.
const {createServer}=await import("../functions/mcp/transport.mjs");

const require=createRequire(import.meta.url);
const {createMcpHandler}=await import(require.resolve("@modelcontextprotocol/server",{paths:["./functions"]}));
const handler=createMcpHandler(()=>createServer(service));
let seq=0;
async function rpc(method,params={}){
  const id=++seq;
  const response=await handler.fetch(new Request("http://localhost/mcp",{
    method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json, text/event-stream"},
    body:JSON.stringify({jsonrpc:"2.0",id,method,params})
  }));
  assert.equal(response.status,200);
  const raw=await response.text();
  const message=response.headers.get("content-type")?.includes("text/event-stream")
    ? raw.split("\n").filter(line=>line.startsWith("data:")).map(line=>JSON.parse(line.slice(5))).find(m=>m.id===id)
    : JSON.parse(raw);
  assert.ok(message?.result&&!message.result.isError,"MCP failure: "+(params.name||method));
  return message.result;
}
const call=(name,args)=>rpc("tools/call",{name,arguments:args});
const create="create_simulation_session";
const {tools}=await rpc("tools/list");
const descriptor=tools.find(tool=>tool.name===create);
for(const name of ["read_simulation_session","advance_simulation_session"]){
  assert.ok(tools.find(t=>t.name===name)?._meta?.ui?.visibility.includes("app"));
}
const uri=descriptor?._meta?.ui?.resourceUri;
const mime="text/html;profile=mcp-app";
assert.ok(uri?.startsWith("ui://"));
assert.equal(descriptor._meta["openai/outputTemplate"],uri);
assert.ok((await rpc("resources/list")).resources.some(r=>r.uri===uri&&r.mimeType===mime));
const resource=(await rpc("resources/read",{uri})).contents.find(c=>c.uri===uri);
assert.equal(resource.mimeType,mime);
// Cached ChatGPT tool descriptors must still be able to address the new shell.
for(const legacy of ["ui://esbiko/simulation-shell-v1.html","ui://esbiko/simulation-shell-v2.html"]){
  const response=await rpc("resources/read",{uri:legacy});
  assert.ok(response.contents.some(c=>c.uri===legacy&&c.text===resource.text&&c.mimeType===mime));
}
const args={simulationId:"physics.mechanics.spring-mass",parameters:{mass:2,k:30}};
const result=await call(create,args);
const {sessionId,token}=result.structuredContent.remoteSession;
const credentials={sessionId,token};
const read=async()=>(await call("read_simulation_session",credentials)).structuredContent;
let browser;
try{
  browser=await chromium.launch();
  const page=await browser.newPage({viewport:{width:360,height:900}});
  const failures=[],calls=[];
  const hostUrl="https://host.invalid/";
  page.on("pageerror",error=>failures.push(error.name));
  // No assets or nested navigation to the lab website should be necessary.
  await page.route("**/*",async route=>{
    if(route.request().url()===hostUrl&&route.request().frame()===page.mainFrame()){
      return route.fulfill({contentType:"text/html",body:"<!doctype html><body></body>"});
    }
    failures.push("Unexpected "+route.request().resourceType()+" request");
    await route.abort();
  });
  await page.goto(hostUrl);
  await page.exposeBinding("invoke",async({frame},params)=>{
    try{
      assert.equal(frame===page.mainFrame(),true);
      assert.ok(["read_simulation_session","advance_simulation_session","get_simulation_trajectory"].includes(params.name));
      assert.ok(params.arguments.sessionId===sessionId&&params.arguments.token===token);
      calls.push(params.name);
      return await rpc("tools/call",params);
    }catch{
      failures.push("Widget tool request failed");
      return {isError:true,content:[]};
    }
  });
  await page.evaluate(({html,result,args})=>{
    const view=document.createElement("iframe");
    view.setAttribute("sandbox","allow-scripts");
    view.style.cssText="border:0;width:100%;height:850px";
    document.body.style.margin="0";
    const send=data=>view.contentWindow.postMessage({jsonrpc:"2.0",...data},"*");
    window.addEventListener("message",async event=>{
      if(event.source!==view.contentWindow||event.data?.jsonrpc!=="2.0")return;
      const {method,params,id}=event.data;
      if(method==="ui/initialize"){
        send({id,result:{
          protocolVersion:params.protocolVersion,hostInfo:{name:"Test host",version:"1.0"},
          hostCapabilities:{serverTools:{}},hostContext:{theme:"light",displayMode:"inline",locale:"en-US"}
        }});
      }else if(method==="ui/notifications/initialized"){
        send({method:"ui/notifications/tool-input",params:{arguments:args}});
        send({method:"ui/notifications/tool-result",params:result});
      }else if(method==="tools/call"){
        send({id,result:await window.invoke(params)});
      }
    });
    view.srcdoc=html;
    document.body.appendChild(view);
  },{html:resource.text,result,args});
  const frame=await page.locator("iframe").elementHandle().then(h=>h.contentFrame());
  await frame.locator("#spring-panel").waitFor({state:"visible",timeout:12000});
  assert.ok(await frame.evaluate(()=>!window.openai),"Unexpected compatibility shim");
  assert.ok(await frame.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Mobile panel overflows");
  async function rendered(state){
    await frame.waitForFunction(({displacement,velocity})=>{
      function read(id){
        const text=document.querySelector(id)?.textContent.replaceAll("−","-")||"";
        return Number(text.match(/[-+]?\d+(?:\.\d+)?/)?.[0]);
      }
      return Math.abs(read("#spring-x")-displacement)<0.006&&Math.abs(read("#spring-v")-velocity)<0.006;
    },state.parameters,{timeout:16000});
  }
  const start=await read();
  assert.equal(start.parameters.mass,2);
  assert.equal(start.parameters.k,30);
  await rendered(start);
  // External commands use the same credentials as the widget. Polling must
  // notice them without an extra tool-result notification from the host.
  await call("advance_simulation_session",{...credentials,expectedRevision:0,seconds:0.5});
  const external=await read();
  assert.equal(external.elapsedSeconds,0.5);
  await rendered(external);
  assert.ok(calls.includes("read_simulation_session"));
  await page.setViewportSize({width:900,height:900});
  await frame.locator("#spring-step").click({timeout:5000});
  const deadline=Date.now()+8000;
  let manual;
  do{
    await page.waitForTimeout(125);
    manual=await read();
  }while(manual.revision<2&&Date.now()<deadline);
  assert.equal(manual.revision,2);
  assert.equal(manual.elapsedSeconds,0.75);
  await rendered(manual);
  assert.equal(calls.filter(name=>name==="advance_simulation_session").length,1);
  assert.deepEqual(failures,[]);
  assert.ok(!await frame.evaluate(secret=>document.body.innerText.includes(secret),token));
  console.log("Inline spring PASS: SDK handshake, isolated 360/900 px host, external advance, same-session step, no remote assets");
}finally{
  await browser?.close();
  await call("close_simulation_session",credentials);
}
