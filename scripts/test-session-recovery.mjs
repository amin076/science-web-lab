// Offline acceptance for the checkpoint-backed adapters. A successful
// read means model state was restored, not that any browser rendered it.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {writeFileSync} from "node:fs";
import {listSimulationControlAdapters,requireSimulationControlAdapter} from "../functions/control/adapterRegistry.mjs";
import {encodeControlCheckpoint,decodeControlCheckpoint} from "../functions/control/checkpointStorage.mjs";

const patches={
  "coulomb-law-3d":{q2:2,x2:1},
  "two-body-gravity":{m1:200,x2:8},
  "spring-mass":{mass:2,k:30},
  "simple-pendulum":{lengthM:1},
  "compound-pendulum":{p1_lengthM1:1.45},
  "html-reference-projectile":{velocityXMps:19},
  "coupled-pendulums-cord":{gravity:8},
  "string-wave-lab":{s1_mode:"pulse"},
  "fractals-2d":{level:2},
  "regular-polygons-circle":{radius:3},
  "solar-system":{focusTarget:"mars"},
  "solar-system-v2":{epochDays:37}
};
const evidence=[];
const digest=state=>createHash("sha256").update(JSON.stringify(state)).digest("hex");
function restore(doc){
  const stored=encodeControlCheckpoint(doc);
  assert.equal(typeof stored.checkpoint,"string");
  return decodeControlCheckpoint(structuredClone(stored));
}
function sample(state){
  const {revision,commandCount,running,elapsedSeconds,camera}=state;
  return {revision,commandCount,running,elapsedSeconds,zoom:camera?.zoom,sha256:digest(state)};
}
function checkNumbers(x){
  if(typeof x==="number")assert.ok(Number.isFinite(x));
  else if(x && typeof x==="object")Object.values(x).forEach(checkNumbers);
}
const close=(actual,target)=>assert.ok(Math.abs(actual-target)<1e-8,actual+" != "+target);
const sessions=listSimulationControlAdapters().filter(({id,adapterVersion})=>
  Object.hasOwn(patches,id.split(".").at(-1)) || adapterVersion==="esbiko-universal-three-camera.v1");
assert.equal(sessions.length,12,"All checkpoint engines are required");
// Camera-only sessions have been upgraded to native models. Preserve camera
// replay and validation coverage against the upgraded adapters.
const upgraded=listSimulationControlAdapters().filter(a=>a.execution==="browser"&&a.cameraMode==="orbit"&&a.commands.includes("set_camera"));
assert.equal(upgraded.length,7);
for(const {id} of upgraded){
  const a=requireSimulationControlAdapter(id),doc=a.create(),previous=structuredClone(doc);
  assert.throws(()=>a.execute(doc,{action:"set_camera",camera:{zoom:-1}}));
  assert.deepEqual(doc,previous);
  const request={action:"set_camera",camera:{yawDegrees:35,zoom:2}};
  const next=a.execute(doc,request).document;
  assert.deepEqual(next,a.execute(restore(doc),request).document);
  assert.equal(next.camera.zoom,2);
  assert.equal(next.revision,1);
  assert.deepEqual(a.expose(restore(next)),a.expose(next));
}
for(const {id,commands} of sessions){
  const a=requireSimulationControlAdapter(id);
  const name=id.split(".").at(-1);
  const parameters=patches[name];
  let uninterrupted=a.create();
  let doc=restore(uninterrupted);
  const read=()=>a.execute(doc,{action:"get_state"}).result;
  const covered=new Set();
  const trajectory={action:"get_trajectory",limit:3,...(name==="compound-pendulum"?{paneIndex:1,rodIndex:1}:{})};
  const points=r=>r.pointsM??r.points;
  const presentation={toSides:17,durationSeconds:2};
  const requests=[
    {action:"get_state"},{action:"get_capabilities"},{action:"set_camera",camera:{zoom:2}},
    {action:"configure",parameters},{action:"play"},{action:"advance",seconds:.125},
    {action:"pause"},{action:"step"},trajectory,{action:"fire",paneIndex:1},
    {action:"advance",seconds:.125},{action:"clear_trails"},{action:"reset"},
    {action:"start_presentation",presentation},{action:"stop_presentation"},
    {action:"start_presentation",presentation},{action:"finish_presentation"}
  ];
  const invalid=[
    {action:"unknown_command"},{action:"set_camera",camera:{zoom:-1}},
    ...(parameters?[{action:"advance",seconds:-1}]:[{action:"play"}])
  ];
  for(const request of requests){
    const {action}=request;
    if(!commands.includes(action))continue;
    const before=read(),saved=structuredClone(doc);
    const bad=invalid[covered.size%invalid.length];
    let rejection;
    assert.throws(()=>a.execute(doc,bad),e=>Boolean(rejection=e.code));
    assert.deepEqual(doc,saved,"Rejected command changed "+id);
    doc=restore(doc);
    assert.deepEqual(read(),before);
    const expected=a.execute(uninterrupted,request);
    uninterrupted=expected.document;
    const {document:next,result,mutation}=a.execute(doc,request);
    const readonly=["get_state","get_capabilities","get_trajectory"].includes(action);
    assert.equal(mutation,!readonly);
    if(readonly)assert.deepEqual(next,saved);
    // The uninterrupted run and a run resumed before every command must agree,
    // including hidden integrator state used on the following step.
    doc=restore(next);
    assert.deepEqual(doc,restore(uninterrupted));
    assert.deepEqual(result,expected.result);
    const after=read();
    assert.deepEqual(after,a.expose(doc));
    assert.equal(after.simulationId,id);
    assert.equal(after.revision,before.revision+Number(mutation));
    assert.equal(after.commandCount,before.commandCount+Number(mutation));
    checkNumbers(after);
    if(mutation){
      assert.equal(result.revision,after.revision);
      assert.deepEqual(result.state,after.state);
    }
    const dt=after.elapsedSeconds-before.elapsedSeconds;
    switch(action){
      case "get_state": assert.deepEqual(result,before); break;
      case "get_capabilities": assert.deepEqual(result,a.descriptor); break;
      case "set_camera": assert.equal(after.camera.zoom,2); break;
      case "configure":
        for(const [key,value] of Object.entries(parameters)){
          assert.notEqual((before.parameters??before.state.parameters)[key],value);
          assert.equal((after.parameters??after.state.parameters)[key],value);
        }
        break;
      case "play": assert.equal(after.running,true); close(dt,0); break;
      case "pause": assert.equal(after.running,false); close(dt,0); break;
      case "advance": close(dt,request.seconds); break;
      case "step": close(dt,a.descriptor.stepSeconds??1/240); break;
      case "get_trajectory":
        assert.ok(Array.isArray(points(result)) && points(result).length<=request.limit,id+" trajectory limit");
        checkNumbers(points(result));
        if(name==="compound-pendulum"){
          const path=points(a.execute(doc,{...request,limit:300}).result);
          assert.ok(path.length>3);
          for(const limit of [1,2,3,4,5,8,10,16,100,300]){
            const trace=points(a.execute(doc,{...request,limit}).result);
            assert.equal(trace.length,Math.min(limit,path.length));
            assert.deepEqual(trace.at(-1),path.at(-1));
            if(limit>1)assert.deepEqual(trace[0],path[0]);
          }
        }
        break;
      case "reset": assert.equal(after.elapsedSeconds,0); assert.equal(after.running,false); break;
      case "fire":
        if(name==="string-wave-lab"){
          assert.equal(doc.checkpoint.lanes[0].events.length,saved.checkpoint.lanes[0].events.length+1);
        }else{
          close(after.state.parameters.p1_angleDeg,30);
          assert.equal(after.running,false);
        }
        break;
      case "clear_trails":
        close(dt,0);
        if(name==="string-wave-lab"){
          assert.ok(saved.checkpoint.lanes[0].events.length>0);
          for(const lane of doc.checkpoint.lanes)assert.equal(lane.events.length,0);
        }else{
          assert.ok(points(a.execute(saved,trajectory).result).length>1);
          assert.ok(points(a.execute(doc,trajectory).result).length<=1);
        }
        break;
      case "start_presentation":
        assert.equal(after.running,true); assert.equal(after.state.presentation.status,"playing"); break;
      case "stop_presentation":
        assert.equal(after.running,false); assert.equal(after.state.presentation.status,"idle"); break;
      case "finish_presentation":
        assert.equal(after.running,false); assert.equal(after.state.presentation.status,"completed");
        assert.equal(after.state.parameters.sides,17); break;
      default: assert.fail("No semantic assertion for "+action);
    }
    covered.add(action);
    evidence.push({id,request,before:sample(before),rejected:bad,rejection,after:sample(after),
      ...(action==="get_trajectory"?{samples:points(result).length}:{})});
  }
  assert.deepEqual(covered,new Set(commands),id+" command coverage");
}
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(evidence,null,2)+"\n");
console.log(JSON.stringify({adapters:sessions.length,commandPairs:new Set(evidence.map(e=>e.id+"/"+e.request.action)).size,
  persistedAndReplayed:evidence.length,rejectedAndRecovered:evidence.length}));
