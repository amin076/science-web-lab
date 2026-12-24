import {arrangeLabels} from '../../src/platform/rendering/labelLayout.js';
import {freePosition} from '../../src/simulations/subjects/physics/electricity/circuits/CircuitSimulator/freePosition.js';
import assert from 'node:assert/strict';
let checks=0;
for(const [width,height] of [[390,340],[900,480],[1280,800]]){
  const parts=[];
  for(let i=0;i<3;i++){
    const p=freePosition(parts,width,height);
    assert(p&&parts.every(q=>Math.abs(p.x-q.x)>=126||Math.abs(p.y-q.y)>=116));
    parts.push(p);checks++;
  }
  assert.deepEqual(freePosition(parts,width,height,31,12),{x:31,y:12});
  const items=Array.from({length:7},()=>({x:width/2,y:height/2,width:74,height:21}));
  const placed=arrangeLabels(items,{left:0,right:width,top:0,bottom:height});
  assert(placed.every(Boolean));
  for(const [i,p] of placed.entries()){
    for(const q of placed.slice(0,i)){assert(Math.abs(p.dy-q.dy)>=24);checks++}
  }
}
assert.equal(freePosition([{x:60,y:60}],120,120),null);
assert.equal(arrangeLabels([{x:-45,y:90,width:45,height:16}],{left:0,top:0,right:600,bottom:400})[0],null);
console.log({checks,explicitCoordinates:true,offscreen:true,fullCanvas:true});
