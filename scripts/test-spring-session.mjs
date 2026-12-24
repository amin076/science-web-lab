// Exercise the same transactions used by HTTP/MCP, without a mounted browser.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {service, documents} from "./session-fixture.mjs";
import {requireSimulationControlAdapter} from "../functions/control/adapterRegistry.mjs";
import {springAt, springDefaults} from "../functions/control/springMass.mjs";

const id = "physics.mechanics.spring-mass";
const adapter = requireSimulationControlAdapter(id);
const close = (a, b, tolerance = 1e-10) => assert.ok(Math.abs(a-b) <= tolerance, a+" vs "+b);
const {sessionId, token} = await service.createControlSession({mass: 2, k: 30}, id);
const credentials = {sessionId, token};
const key = "simulationControlSessionsV1/" + sessionId;
const read = () => service.readControlSession({...credentials, includeCheckpoint:true});
const send = (action, fields={}) => service.commandControlSession({...credentials, request:{action, ...fields}});
const initial = await read();
assert.equal(initial.view, null);
assert.equal(initial.execution,"server");
assert.equal(initial.elapsedSeconds,0);
assert.deepEqual(initial.parameters,{...springDefaults,mass:2,k:30});
assert.equal(initial.state.acceleration,-30);
assert.equal(initial.state.energyJ,60);
assert.equal(adapter.descriptor.requiresOpenView,false);
assert.equal(typeof documents.get(key).checkpoint,"string");
for(const parameters of [{}, {mass:0}, {mass:"2"}, {displacement:-6}, {damping:2.01},
  {velocity:11}, {k:101}, {showTrails:1}, {k:Infinity}, {damping:NaN}, {debug:true}]) {
  await assert.rejects(send("configure",{parameters}), {code:"INVALID_CONTROL_INPUT"});
}
for(const seconds of [0, -1, 2.001, "1", NaN, null]) {
  await assert.rejects(send("advance",{seconds}),{code:"INVALID_CONTROL_INPUT"});
}
for(const camera of [{x:1},{zoom:5},{yawDegrees:10},{zoom:0.5},{zoom:1.1,y:1.1}]) {
  await assert.rejects(send("set_camera",{camera}),{code:"INVALID_CONTROL_INPUT"});
}
assert.deepEqual(await read(),initial);
await send("configure",{parameters:{damping:0}});
await send("play");
const started = await read();
assert.equal(started.running,true);
assert.equal(started.elapsedSeconds,0);
const args = {...credentials,request:{action:"advance",seconds:0.25},expectedRevision:2,requestId:randomUUID()};
const receipt = await service.commandControlSession(args);
assert.equal(receipt.revision,3);
assert.equal((await service.commandControlSession(args)).duplicate,true);
await assert.rejects(service.commandControlSession({...args,requestId:randomUUID()}),{code:"REVISION_CONFLICT"});
await send("pause");
const paused = await read();
assert.equal(paused.revision,4);
assert.equal(paused.running,false);
assert.equal(paused.state.running,false);
assert.equal(paused.elapsedSeconds,0.25);
assert.equal(paused.view,null);
const w = Math.sqrt(15);
close(paused.state.parameters.displacement,2*Math.cos(w/4));
close(paused.state.parameters.velocity,-2*w*Math.sin(w/4));
close(paused.state.energyJ,60);
assert.deepEqual(await read(),paused);
const trace = (await send("get_trajectory",{limit:50})).result.points;
assert.equal(trace.length,16);
assert.equal(trace[0].t,0);
assert.equal(trace.at(-1).t,0.25);
assert.equal(trace.at(-1).displacement,paused.parameters.displacement);
assert.equal(trace.at(-1).velocity,paused.parameters.velocity);
await send("step");
close((await read()).elapsedSeconds,0.25+1/60);
await send("set_camera",{camera:{zoom:2,x:0.5}});
assert.deepEqual((await read()).camera,{zoom:2,x:0.5,y:0});
await send("set_camera",{camera:{zoom:1}});
assert.deepEqual((await read()).camera,{zoom:1,x:0,y:0});
await send("configure",{parameters:{displacement:-1,velocity:1}});
await send("advance",{seconds:1});
await send("configure",{parameters:{showTrails:false}});
assert.equal((await read()).checkpoint.points.length,61);
await send("reset");
const reset = await read();
assert.equal(reset.elapsedSeconds,0);
assert.equal(reset.checkpoint.points.length,1);
assert.deepEqual(reset.parameters,{...initial.parameters,displacement:-1,velocity:1,showTrails:false,damping:0});
for(let i=0;i<3;i++)await send("advance",{seconds:2});
assert.equal((await send("get_trajectory",{limit:300})).result.points.length,300);
assert.equal((await read()).elapsedSeconds,6);
// Refuse an old browser event-log session instead of silently turning it into
// an unrelated new experiment. The owner must still be able to close it.
documents.set(key,{...documents.get(key),sessionVersion:"esbiko-browser-model.v1",
  checkpoint:JSON.stringify({events:[]})});
await assert.rejects(read(),{code:"SESSION_VERSION_CHANGED"});
await assert.rejects(send("step"),{code:"SESSION_VERSION_CHANGED"});
await service.deleteControlSession(credentials);
assert(!documents.has(key));

// Independent closed forms for the three damping regimes.
for(const t of [0,0.016,0.25,1,2]){
  const under = springAt({mass:1,k:2,damping:2,displacement:1,velocity:-1},t);
  close(under.displacement,Math.exp(-t)*Math.cos(t));
  close(under.velocity,-Math.exp(-t)*(Math.cos(t)+Math.sin(t)));
  const critical = springAt({mass:1,k:1,damping:2,displacement:1,velocity:0},t);
  close(critical.displacement,(1+t)*Math.exp(-t));
  close(critical.velocity,-t*Math.exp(-t));
  const over = springAt({mass:0.5,k:1.5,damping:2,displacement:2,velocity:-4},t);
  close(over.displacement,Math.exp(-t)+Math.exp(-3*t));
  close(over.velocity,-Math.exp(-t)-3*Math.exp(-3*t));
}
// Splitting an interval preserves the phase. Unedited evolved values may
// exceed input limits, so do not re-validate them as new user inputs.
for(const [mass,k,damping] of [[0.1,100,0],[10,1,0.1],[0.1,1,2],[1,1,1.99999999999],[0.5,2,2]]) {
  const p={mass,k,damping,displacement:5,velocity:10};
  const energy=({velocity:v,displacement:x})=>(mass*v*v+k*x*x)/2;
  const start=adapter.create(p);
  const run=(doc,seconds)=>adapter.execute(doc,{action:"advance",seconds}).document;
  const single=adapter.expose(run(start,2));
  const split=adapter.expose(run(JSON.parse(JSON.stringify(run(start,0.3))),1.7));
  close(single.parameters.displacement,split.parameters.displacement);
  close(single.parameters.velocity,split.parameters.velocity);
  if(!damping)close(single.state.energyJ,energy(p));
  else assert(single.state.energyJ < energy(p));
}
console.log("Spring session PASS: browser-free playback, exact dynamics, samples, camera, rejection, idempotency and version checks");
