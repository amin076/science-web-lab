import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import {service,documents,validateStoredValue} from "./session-fixture.mjs";
import {listSimulationControlAdapters,requireSimulationControlAdapter}
  from "../functions/control/adapterRegistry.mjs";

const patches={
  "physics.mechanics.two-body-gravity":{m1:200},
  "physics.electricity.coulomb-law-3d":{q2:2},
  "physics.mechanics.spring-mass":{mass:2,k:30},
  "physics.mechanics.simple-pendulum":{lengthM:1.5},
  "astronomy.space.solar-system":{focusTarget:"jupiter"},
  "astronomy.space.solar-system-v2":{focusTarget:"mars",epochDays:12},
  "physics.mechanics.compound-pendulum":{p2_initialAngleDeg1:155.2},
  "physics.mechanics.html-reference-projectile":{velocityXMps:12},
  "physics.waves.coupled-pendulums-cord":{tension:60},
  "physics.waves.string-wave-lab":{s1_freq:2},
};
let reproduced=0;
for(const {id,commands} of listSimulationControlAdapters()){
  // Browser-owned models are tested through the same fixture in a separate
  // process below, keeping each test within the 40-session hourly limit.
  if(service.getControlDescriptor(id).execution==="browser")continue;
  assert(commands.includes("configure"));
  const adapter=requireSimulationControlAdapter(id);
  try{validateStoredValue(adapter.create({}));}catch(error){assert.match(error.message,/nested arrays/);reproduced++;}
  const created=await service.createControlSession({},id);
  const credentials={sessionId:created.sessionId,token:created.token};
  const storageKey="simulationControlSessionsV1/"+created.sessionId;
  assert.equal(typeof documents.get(storageKey).checkpoint,"string");
  const before=await service.readControlSession({...credentials,includeCheckpoint:true});
  assert.equal(typeof before.checkpoint,"object","HTTP checkpoint responses must stay compatible");
  assert.deepEqual(before.state,adapter.expose(adapter.create({})).state);
  await service.commandControlSession({...credentials,expectedRevision:0,
    request:{action:"configure",parameters:patches[id]}});
  const configured=await service.readControlSession({...credentials,includeCheckpoint:true});
  if(id==="physics.electricity.coulomb-law-3d"){
    assert.equal(configured.state.force.direction,"repulsive");
    assert.equal(configured.parameters.q2,2);
    await service.deleteControlSession(credentials);
    continue;
  }
  const expected=adapter.execute(configured,{action:"advance",seconds:0.2});
  await service.commandControlSession({...credentials,expectedRevision:1,
    request:{action:"advance",seconds:0.2}});
  const after=await service.readControlSession({...credentials,includeCheckpoint:true});
  assert.equal(after.revision,2);
  assert.ok(Math.abs(after.elapsedSeconds-0.2)<1e-8);
  assert.deepEqual(after.state,adapter.expose(expected.document).state,
    "Persistence must preserve measured physics and deterministic continuation");
  assert.deepEqual(after.checkpoint,expected.document.checkpoint);
  await assert.rejects(service.commandControlSession({...credentials,expectedRevision:0,
    request:{action:"advance",seconds:0.1}}),{code:"REVISION_CONFLICT"});
  await assert.rejects(service.readControlSession({...credentials,token:"0".repeat(64)}),
    {code:"INVALID_SESSION_TOKEN"});

  if(id==="physics.waves.string-wave-lab"){
    // Sessions created before this deployment use an object, not a JSON string.
    documents.set(storageKey,{...documents.get(storageKey),checkpoint:after.checkpoint});
    assert.deepEqual((await service.readControlSession(credentials)).state,after.state);
    await service.commandControlSession({...credentials,request:{action:"advance",seconds:0.1}});
    assert.equal(typeof documents.get(storageKey).checkpoint,"string");
    assert.ok(Math.abs((await service.readControlSession(credentials)).elapsedSeconds-0.3)<1e-8);
  }
  await service.deleteControlSession(credentials);
  assert.equal(documents.has(storageKey),false);
  console.log(id+": create/configure/advance/read/checkpoint/close PASS");
}
assert.equal(reproduced,3,"Reproduce all three original nested-array persistence failures");
console.log("All persistent adapters, legacy sessions and token/revision checks PASS");

// Independent session budgets must leave other sessions usable and reject atomically.
const a=await service.createControlSession(),b=await service.createControlSession();
const hour=new Date().toISOString().slice(0,13).replace(/[^0-9]/g,"");
const keyA="simulationControlHourlyLimitsV1/session-"+a.sessionId+"-"+hour;
documents.set(keyA,{count:300});
const request={action:"advance",seconds:0.1};
const beforeQuota=await service.readControlSession(a);
await assert.rejects(service.commandControlSession({...a,request}),{code:"SESSION_CONTROL_LIMIT"});
assert.deepEqual(await service.readControlSession(a),beforeQuota);
await service.commandControlSession({...b,request});
await assert.rejects(service.commandControlSession({...a,token:"0".repeat(64),request}),{code:"INVALID_SESSION_TOKEN"});
documents.set("simulationControlHourlyLimitsV1/action-"+hour,{count:1200});
await assert.rejects(service.commandControlSession({...b,request}),{code:"GLOBAL_CONTROL_LIMIT"});
assert.equal((await service.readControlSession(b)).revision,1);
console.log("Independent session quotas, global ceiling and atomic rejection PASS");

execFileSync(process.execPath,["scripts/test-browser-model-contract.mjs"],{stdio:"inherit"});
execFileSync(process.execPath,["scripts/test-spring-session.mjs"],{stdio:"inherit"});
