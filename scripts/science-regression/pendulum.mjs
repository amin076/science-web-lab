import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const {createSimplePendulumModel:pend,samplePendulum} = await import(pathToFileURL(
  resolve(process.argv[2] || '.', 'src/esbiko-physics/mechanics/simplePendulumModel.js')));
const out={pendulum:[]};
// Nonlinear period by arithmetic-geometric mean, independent of the solver.
function exact(deg,L){let a=1,b=Math.cos(deg*Math.PI/360);for(let i=0;i<9;i++) [a,b]=[(a+b)/2,Math.sqrt(a*b)];return 2*Math.PI*Math.sqrt(L/9.81)/a}
for(const deg of [5,60])for(const L of [.5,1,2])for(const mass of [1,4])for(const hz of [240,480,960]){
 const m=pend({lengthM:L,entryAngle:deg,massKg:mass,elasticity:1}),T=exact(deg,L);
 let p=m.snapshot(),E=p.total,cross=[],peak=0;
 for(let i=0;i<Math.ceil(3.5*T*hz);i++){
  m.advance(1/hz);let s=m.snapshot();
  if(p.theta>0&&s.theta<=0)cross.push(p.tSec+p.theta/(p.theta-s.theta)/hz);
  if(s.tSec<=T)peak=Math.max(peak,Math.abs(s.total/E-1));p=s;
 }
 const periods=cross.slice(1,4).map((v,i)=>v-cross[i]),avg=periods.reduce((a,b)=>a+b)/periods.length;
 out.pendulum.push({deg,L,mass,hz,T,linear:2*Math.PI*Math.sqrt(L/9.81),periods,avg,absError:Math.abs(avg-T),relativeError:avg/T-1,peak});
}
const periods=out.pendulum;
const error=Math.max(...periods.map(x=>Math.abs(x.relativeError)));
const peak=Math.max(...periods.map(x=>x.peak));
console.log({count:periods.length, maxRelativePeriodError:error,peakFirstCycleEnergyError:peak});
assert.equal(periods.length,36);
assert(periods.every(x=>x.periods.length===3));
assert(error<5e-5 && peak<0.011);
const p=pend({lengthM:1,entryAngle:60}),history=[];
function observe(){
  const snapshot=p.snapshot();
  const row=samplePendulum(snapshot,snapshot.parameters,history);
  assert.equal(snapshot.alpha,row.alpha);
  assert.equal(snapshot.posX,row.posX);
  assert.equal(snapshot.tSec,row.t);
  return row;
}
const first=observe();
assert(Math.abs(first.posX-Math.sqrt(.75))<1e-10);
p.configure({lengthM:2,pxPerMeter:240});
assert.equal(observe().posX,first.posX*2);
assert.equal(history.length,1);
p.advance(.25);
observe();
assert.equal(history.length,2);
const cp=p.checkpoint();
p.advance(.25);
const next=p.snapshot();
p.restore(cp);
p.advance(.25);
assert.deepEqual(p.snapshot(),next);
for(const bad of [{theta:NaN},{omega:Infinity},{tSec:-1},{trail:[[NaN,0]]},{parameters:{massKg:0}}]){
  assert.throws(()=>p.restore({...cp,...bad}));
  assert.deepEqual(p.snapshot(),next);
}
for (const dt of [-1,NaN,Infinity]) assert.throws(()=>p.advance(dt));
p.reset();
observe();
assert.equal(history.length,1);
for(let i=0;i<905;i++){p.advance(1/240);observe();}
assert.equal(history.length,900);
assert(history.every((r,i)=>i===0||history[i-1].t<r.t));
console.log('PASS: SI chart samples, pause, reset, checkpoint and replay.');
