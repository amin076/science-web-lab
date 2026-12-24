// Offline numerical probe of the active focus branch on the trusted reviewed commit.
// Node >= 22.15, no external npm dependencies. No browser or claimed wall-clock evidence.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {registerHooks} from 'node:module';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const base = process.argv[2] || ".";

const root='src/simulations/subjects/astronomy/space/solar-system/';
const path = x=>pathToFileURL(resolve(base,x));
const scaleFile = path(root+'physics/entireSolarScale.jsx');
registerHooks({load(url,ctx,next) {
 if (url===scaleFile.href) return {format:'module',source:readFileSync(scaleFile,'utf8'),shortCircuit:true};
 return next(url,ctx);
}});
const modelFile=path('src/esbiko-physics/astronomy/solarSessionModel.js');
const {solarPositions, solarScale, createSolarSessionModel, SOLAR_SCHEMA}=await import(modelFile);
const appFile=path(root+'SolarSystemSimulator.jsx');
const app=readFileSync(appFile,'utf8');
const start=app.indexOf('  const sessionClock=useSolarSessionClock();',app.indexOf('function ManualCameraController('));
const end=app.indexOf('  const maxDist = scaleMode ===',start);
assert(start>=0 && end>start);
const body=app.slice(start,end);
assert(body.includes('useFrame(') && body.includes('focusTransitionRef'));
class Vector3 {
 constructor(x=0,y=0,z=0){this.set(x,y,z)}
 set(x,y,z){Object.assign(this,{x,y,z});return this}
 copy(v){return this.set(v.x,v.y,v.z)}
 addScaledVector(v,k){return this.set(this.x+k*v.x,this.y+k*v.y,this.z+k*v.z)}
 add(v){return this.addScaledVector(v,1)}
 sub(v){return this.addScaledVector(v,-1)}
 multiplyScalar(k){return this.set(this.x*k,this.y*k,this.z*k)}
 lengthSq(){return this.x**2+this.y**2+this.z**2}
 length(){return Math.sqrt(this.lengthSq())}
 normalize(){return this.multiplyScalar(1/(this.length()||1))}
 lerp(v,u){return this.set(this.x+u*(v.x-this.x),this.y+u*(v.y-this.y),this.z+u*(v.z-this.z))}
 lerpVectors(a,b,u){return this.copy(a).lerp(b,u)}
 toArray(){return [this.x,this.y,this.z]}
}
const dist=(x,y)=>Math.hypot(...x.map((a,i)=>a-y[i]));
function run(v2,scaleMode,hz,reduced=false){
 const model=createSolarSessionModel({scaleMode,speed:0},v2);
 const initial=model.snapshot();
 const controls={target:new Vector3(),update(){}};
 const camera={position:new Vector3(0,60,200)};
 let tick;
 const ctx={window:{matchMedia:()=>({matches:reduced})},
  focusTarget:'system',focusRequestId:0,remoteCamera:null,isTouring:false,cameraApiRef:null,
  scaleMode,targets:initial.positions,scale:solarScale(scaleMode),solarPositions,
  THREE:{Vector3},controls,useRef:current=>({current}),useMemo:fn=>fn(),useCallback:fn=>fn,
  useFrame:fn=>{tick=fn},useSolarSessionClock:()=>({v2,current:{phaseSeconds:0},epochDays:0})
 };
 const ctl=runInNewContext(body+'\n controlsRef.current=controls;cameraAdapterRef.current={};\n'+
  '({remaining:()=>focusTransitionRef.current,set:t=>{focusTarget=t;focusRequestId++}})',ctx,{timeout:800});
 function go(id){
   const coords=[camera.position.toArray()],look=[controls.target.toArray()];
   ctl.set(id);
   do{
     tick({camera},1/hz);
     coords.push(camera.position.toArray());look.push(controls.target.toArray());
     assert(coords.length<4*hz);
   }while(ctl.remaining()>0.001);
   const chord=dist(coords.at(-1),coords[0]),pan=dist(look.at(-1),look[0]);
   assert(chord>0 && pan>0 && coords.flat().every(Number.isFinite));
   const count=coords.length-1;
   const steps=coords.slice(1).map((x,i)=>dist(x,coords[i])/chord);
   const interior=coords.slice(1,-1).filter(x=>dist(x,coords[0])>1e-8*chord && dist(x,coords.at(-1))>1e-8*chord);
   const samples=[...new Set([0,1,Math.ceil(count/2),count])].map(i=>({frame:i,camera:coords[i],lookAt:look[i]}));
   return {to:id,frames:count,syntheticSeconds:count/hz,interiorPositions:interior.length,
    maximumStepOverChord:Math.max(...steps),firstLookAtStepFraction:dist(look[1],look[0])/pan,
    finalTargetError:dist(look.at(-1),initial.positions[id]),samples:hz===60?samples:undefined};
 }
 go("jupiter");
 const first=go("uranus"),still=camera.position.toArray();
 let holdMaxDeviation=0;
 for(let i=0;i<5*hz;i++){tick({camera},1/hz);holdMaxDeviation=Math.max(holdMaxDeviation,dist(camera.position.toArray(),still));}
 const second=go("mars");
 return {version:v2?2:1,scaleMode,hz,first,holdFrames:5*hz,holdMaxDeviation,second};
}
const observations=[];
for(const v of [false,true]) for(const m of SOLAR_SCHEMA.properties.scaleMode.enum)
 for(const hz of [30,60,120])observations.push(run(v,m,hz));
for (const result of observations) {
  assert(result.holdMaxDeviation<1e-7);
  for (const move of [result.first,result.second]) {
    assert(Math.abs(move.syntheticSeconds-2.2)<1e-7);
    assert.equal(move.interiorPositions, move.frames-1);
    assert(move.maximumStepOverChord<0.04);
    assert(move.finalTargetError<1e-7);
  }
  const quick=run(result.version===2,result.scaleMode,result.hz,true);
  for (const move of [quick.first,quick.second]) {
    assert.equal(move.frames,1);
    assert(move.finalTargetError<1e-7);
  }
}
console.log('PASS: 36 smooth and 36 reduced-motion focus changes, 5 s stationary target holds, synthetic frames.');
