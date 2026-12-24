// Runs locally using the existing in-memory Firestore boundary. The separate
// browser suite must demonstrate that native user-facing engines supply reports.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {service} from "./session-fixture.mjs";
import {liveSpecs} from "../functions/control/liveAdapter.mjs";
import {listSimulationProfiles} from "../functions/mcp/simulationRegistry.mjs";
import {SESSION_ACTION_TO_TOOL as tool} from "../functions/mcp/sessionToolContract.mjs";
import {writeFileSync} from "node:fs";
const profiles=listSimulationProfiles(),checks=[];
assert.equal(profiles.length,40);
assert.equal(new Set(profiles.map(p=>p.id)).size,profiles.length);
assert(!profiles.some(p=>p.id.includes("gearbox")));
assert.equal(profiles.filter(p=>p.sessionMode==="model").length,11);
assert.equal(profiles.filter(p=>p.sessionMode==="browser-model").length,29);
for(const p of profiles){
  const {id}=p,spec=liveSpecs[id];
  const descriptor=service.getControlDescriptor(id);
  assert(descriptor.commands.includes("configure")&&p.tools.includes("create_simulation_session"));
  for(const command of descriptor.commands)assert(p.tools.includes(tool[command]),id);
  if(!spec)continue;
  const {sessionId,token}=await service.createControlSession(spec.probe,id);
  const credentials={sessionId,token};
  const read=()=>service.readControlSession({...credentials,includeCheckpoint:true});
  const clientId=randomUUID();
  let rev=0;
  const first=await read();
  assert.equal(first.delivery,"pending");assert.equal(first.state,null);
  assert.deepEqual(first.checkpoint.events[0].parameters,spec.probe);
  const sample={...credentials,clientId,revision:0,sequence:1,build:first.build,
    observation:{state:{parameters:spec.probe,running:false,sample:[[1,2]]}}};
  for(const patch of [{build:"stale"},{token:"a".repeat(64)},{revision:2},
    {observation:{state:{parameters:{},token:"no"}}},{observation:{state:{parameters:{},data:"x".repeat(25000)}}}]){
    await assert.rejects(service.acknowledgeView({...sample,...patch}));
  }
  await service.acknowledgeView(sample);
  await assert.rejects(service.acknowledgeView(sample),{code:"STALE_REPORT"});
  assert.deepEqual((await read()).state,sample.observation.state);
  assert(!JSON.stringify(await read()).includes(token));
  const cmd=request=>service.commandControlSession({...credentials,request});
  for(const parameters of [{},{unexpectedField:42},{[Object.keys(spec.probe)[0]]:null}]){
    await assert.rejects(cmd({action:"configure",parameters}),{code:"INVALID_CONTROL_INPUT"});
  }
  for(const action of ["advance","play","set_camera"].filter(a=>!descriptor.commands.includes(a)))
    await assert.rejects(cmd({action,seconds:.1,camera:{zoom:2}}));
  assert.equal((await read()).revision,0);
  const attempts=[];
  for(const request of [{action:"configure",parameters:spec.probe},{action:"advance",seconds:.1},{action:"step"},
    {action:"play"},{action:"pause"},{action:"set_camera",camera:{zoom:1.2,x:0.1}},{action:"reset"}]){
    if(!descriptor.commands.includes(request.action))continue;
    const args={...credentials,request,requestId:randomUUID(),expectedRevision:rev};
    const result=await service.commandControlSession(args);
    assert.equal(result.revision,++rev);
    assert.equal(result.result.delivery,"pending");assert.equal(result.result.state,null);
    assert((await service.commandControlSession(args)).duplicate);
    const doc=await read();
    assert.equal(doc.checkpoint.events.length,rev+1);
    assert.equal(doc.checkpoint.events.at(-1).action,request.action==="step"?"advance":request.action);
    assert.equal(doc.revision,rev);
    assert.equal(doc.view,null);
    await assert.rejects(service.acknowledgeView(sample),{code:"REVISION_CONFLICT"});
    await service.acknowledgeView({...sample,sequence:rev+1,revision:rev});
    assert.equal((await read()).delivery,"observed");
    attempts.push(request.action);
  }
  if(spec.playback)assert.equal((await cmd({action:"get_trajectory"})).result.points.length,1);
  await service.deleteControlSession(credentials);
  await assert.rejects(read(),{code:"SESSION_NOT_FOUND"});
  checks.push({id,commands:descriptor.commands,mutations:attempts,fields:Object.keys(descriptor.schema.properties).length});
}
assert.equal(checks.length,29);
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(checks,null,2));
console.log("Browser model service checks PASS",checks.length,"sessions",checks.reduce((n,c)=>n+c.mutations.length,0),"mutations plus duplicate retries");
