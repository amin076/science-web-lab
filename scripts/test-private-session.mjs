// Fully local. Replace only the Firestore persistence boundary.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {documents,service,Timestamp} from "./session-fixture.mjs";
import {requireSimulationControlAdapter} from "../functions/control/adapterRegistry.mjs";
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
const simulationId="physics.electricity.coulomb-law-3d";
const catalog=await call("list_science_simulations");
assert.equal(catalog.count,40);
assert.equal(catalog.persistentControlCount,18);
const schema=await call("get_simulation_control_schema",{simulationId});
assert(schema.capabilities.tools.includes("configure_simulation_session"));
assert(!schema.capabilities.tools.includes("advance_simulation_session"));
assert.equal(schema.capabilities.schema.properties.q2.description,"µC");
const {remoteSession:{sessionId,token}}=await call("create_simulation_session",{simulationId});
const credentials={sessionId,token};
const read=()=>call("read_simulation_session",credentials);
const write=(request,expectedRevision,requestId)=>service.commandControlSession({...credentials,request,expectedRevision,requestId});
const storageKey="simulationControlSessionsV1/"+sessionId;
const parameters={q1:2,q2:-3,x1:0,x2:2},requestId=randomUUID();
const args={...credentials,parameters,expectedRevision:0,requestId};
assert.equal((await read()).revision,0);
const once=await call("configure_simulation_session",args);
assert.equal(once.revision,1);
const first=await read();
assert.equal(first.state.force.direction,"attractive");
assert(Math.abs(first.state.forceOnFirstN[0]-0.013485)<1e-12);
assert.equal(first.lastCommand.requestId,requestId);
assert.equal(first.view,null);
assert(!JSON.stringify(first).includes(token));
const duplicate=await call("configure_simulation_session",args);
assert(duplicate.duplicate&&!duplicate.mutation&&duplicate.readRequired);
assert.deepEqual(await read(),first);
const checkpoint=await service.readControlSession({...credentials,includeCheckpoint:true});
const view={...credentials,revision:1,build:checkpoint.build};
await assert.rejects(service.acknowledgeView({...view,token:"b".repeat(64)}),{code:"INVALID_SESSION_TOKEN"});
await assert.rejects(service.acknowledgeView({...view,build:"old"}),{code:"VIEW_MISMATCH"});
await service.acknowledgeView(view);
assert.equal((await read()).view.kind,"client-applied");
await assert.rejects(write({action:"reset"},0,requestId),{code:"REQUEST_ID_CONFLICT"});
await assert.rejects(write({action:"reset"},0),{code:"REVISION_CONFLICT"});
await assert.rejects(write({action:"reset"},undefined,randomUUID()),{code:"INVALID_RECEIPT"});
await assert.rejects(write({action:"configure",parameters:{q2:11}},1),/Invalid/);
await assert.rejects(write({action:"advance",seconds:.1},1),/Unsupported/);
await write({action:"configure",parameters:{x2:4,q2:3}},1);
const second=await read();
assert.equal(second.view,null);
assert.equal(second.state.force.direction,"repulsive");
assert(Math.abs(second.state.forceOnFirstN[0]/first.state.forceOnFirstN[0]+.25)<1e-10);
await assert.rejects(service.acknowledgeView(view),{code:"REVISION_CONFLICT"});
assert.equal((await call("configure_simulation_session",args)).currentRevision,2);
await write({action:"configure",parameters:{q2:0}},2);
assert.equal((await read()).state.force.newtons,0);
await write({action:"configure",parameters:{x2:0}},3);
assert.equal((await read()).state.forceOnFirstN,null);
const stored=documents.get(storageKey);
documents.set(storageKey,{...stored,sessionVersion:"incompatible"});
await assert.rejects(service.readControlSession(credentials),{code:"SESSION_VERSION_CHANGED"});
documents.set(storageKey,{...stored,expiresAt:Timestamp.fromMillis(0)});
await assert.rejects(service.readControlSession(credentials),{code:"SESSION_EXPIRED"});
documents.set(storageKey,stored);
await call("close_simulation_session",credentials);
await assert.rejects(service.readControlSession(credentials),{code:"SESSION_NOT_FOUND"});
for(const id of ["physics.mechanics.compound-pendulum","physics.waves.string-wave-lab"]){
 const a=requireSimulationControlAdapter(id);
 assert.equal(a.execute(a.create(),{action:"get_trajectory",limit:1}).result.pointsM.length,1);
}
console.log(JSON.stringify({simulationId,calls:count,discovered:catalog.count,persistent:catalog.persistentControlCount,
 firstN:first.state.forceOnFirstN[0],secondN:second.state.forceOnFirstN[0],duplicate:"suppressed",
 stale:"rejected",view:"revision-bound",version:"checked",expiry:"checked",closed:true}));
