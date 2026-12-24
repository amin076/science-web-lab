import assert from "node:assert/strict";
import { PerspectiveCamera, Vector3 } from "three";
import { registerLocalCamera, commandLocalCamera, readLocalCameras } from "../../src/platform/agent/localCameraViews.js";
import { createSolarCameraBridge } from "../../src/simulations/subjects/astronomy/space/solar-system/adapter/solarCameraBridge.js";
import { fitView, constrainView, mapPixel } from "../../src/platform/lab/planeView.js";

for (const [width,height] of [[390,844],[844,390],[1280,720]]) {
  for (const zoom of [0.1,1,1.2,2,4,7]) {
    const view=constrainView({zoom,x:-900,y:30},width,height);
    assert(view.zoom>=1 && view.zoom<=4);
    assert(Math.abs(view.x)<=width*(view.zoom-1)/2);
    assert(Math.abs(view.y)<=height*(view.zoom-1)/2);
    if (zoom<=1) assert.deepEqual(view,fitView);
    for(const p of [{x:0,y:0},{x:width/3,y:height/7},{x:width,y:height}]) {
      const out=mapPixel(view,width,height,p);
      const restored=mapPixel(view,width,height,out,true);
      assert(Math.hypot(restored.x-p.x,restored.y-p.y)<1e-10);
    }
  }
}
for (const zoom of [0, -1,NaN,Infinity]) assert.throws(()=>constrainView({zoom,x:0,y:0},10,50));
console.log("PASS 54 pixel round trips across portrait, landscape and desktop, zoom bounds and invalid inputs.");

const camera=new PerspectiveCamera(65,1,0.1,1000);
camera.position.set(0,0,10);
let connected=true, frames=0;
const controls={target:new Vector3(),enabled:true,update(){camera.lookAt(this.target);}};
const off=registerLocalCamera({camera,controls,live:()=>connected,invalidate:()=>frames++});
const [a]=readLocalCameras();
assert.equal(a.distance,10);
assert.deepEqual([a.near,a.far,a.fov],[0.1,1000,65]);
assert.equal(commandLocalCamera(a.id,{action:"zoom",factor:2}).distance,5);
const p=commandLocalCamera(a.id,{action:"orbit",yawDegrees:90}).position;
assert(Math.abs(p[0]-5)<1e-8);
assert.deepEqual(commandLocalCamera(a.id,{action:"reset"}).position,[0,0,10]);
assert.equal(frames,3);
controls.enabled=false;
assert.throws(()=>commandLocalCamera(a.id,{action:"reset"}));
connected=false;
assert.deepEqual(readLocalCameras(),[]);
off(); connected=true;
assert.throws(()=>commandLocalCamera(a.id,{action:"reset"}));
assert.equal(frames,3);
console.log("PASS local Three camera operation, optics readout, invalidation, locks, disconnect and cleanup.");

let touring=false,calls=0;
const active=()=>true,run=c=>{calls++;return c.action;};
const bridge=createSolarCameraBridge({available:true,isTouring:()=>touring,timeoutMs:1000});
const unmount=bridge.mount();
assert.equal(bridge.status().state,"warming");
await assert.rejects(bridge.execute({action:"zoom",factor:0}),RangeError);
const read=bridge.execute({action:"read"});
assert.equal(bridge.status().waiting,1); assert.equal(calls,0);
const old=bridge.attach(run,active);
assert.equal(await read,"read"); assert.equal(calls,1);
const current=bridge.attach(run,active);
old();
assert.equal(await bridge.execute({action:"zoom",factor:2}),"zoom");
assert.equal(bridge.status().generation,2); assert.equal(calls,2);
current();
const later=bridge.execute({action:"reset"});
touring=true;bridge.onTourStart();
await assert.rejects(later,{code:"CAMERA_BUSY"});
await assert.rejects(bridge.execute({action:"read"}),{code:"CAMERA_BUSY"});
touring=false;
const stale=bridge.execute({action:"reset"});
unmount();
await assert.rejects(stale,{code:"CAMERA_DETACHED"});
await assert.rejects(bridge.execute({action:"read"}),{code:"CAMERA_DETACHED"});
const map=createSolarCameraBridge({available:false,isTouring:()=>false});
map.mount();
await assert.rejects(map.execute({action:"read"}),{code:"CAMERA_UNSUPPORTED"});
const slow=createSolarCameraBridge({available:true,isTouring:()=>false,timeoutMs:10});
slow.mount();
await assert.rejects(slow.execute({action:"zoom",factor:2}),{code:"CAMERA_TIMEOUT"});
slow.attach(run,active);
await Promise.resolve();
assert.equal(slow.status().waiting,0);
assert.equal(calls,2);
console.log("PASS cold first request, binding replacement, stale cleanup, tour, teardown, fallback, timeout and no delayed write.");

const queue=createSolarCameraBridge({available:true,isTouring:()=>false,timeoutMs:1000});
const detach=queue.mount();
const arrivals=Array.from({length:16},(_,i)=>queue.execute({action:"zoom",factor:1+i/20}));
assert.equal(queue.status().waiting,16);
await assert.rejects(queue.execute({action:"reset"}),{code:"CAMERA_BUSY"});
const order=[];
queue.attach(c=>order.push(c.factor),active);
await Promise.all(arrivals);
assert.deepEqual(order,Array.from({length:16},(_,i)=>1+i/20));
assert.equal(queue.status().waiting,0);
queue.attach(run,()=>false);
await assert.rejects(queue.execute({action:"reset"}),{code:"CAMERA_DETACHED"});
detach();
assert.equal(calls,2);
console.log("PASS bounded queue, FIFO, single execution and disconnected renderer rejection.");
