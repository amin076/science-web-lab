import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync,existsSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2] || '.','src');
const file=p=>pathToFileURL(resolve(root,p));
const {createSimplePendulumModel:create}=await import(file('esbiko-physics/mechanics/simplePendulumModel.js'));
const el='simulations/subjects/physics/electricity/',newfile=file(el+'_shared/measureCoulomb.js');
const get=p=>readFileSync(file(p),'utf8');
const lib=existsSync(newfile)?await import(newfile):{};
const code=get(el+'_shared/hooks/useElectromagnetismCore.js');
const body=code.split('const physicsState = useMemo(() => {')[1].split('}, [pos1, pos2')[0];
const data=[];
function check(key,got,want,unit=''){data.push({key,got,want,unit,pass:typeof want==='number'?Number.isFinite(got)&&Math.abs(got-want)<1e-10:got===want})}
for(let dim of ['2d','3d'])for(let [q2,r] of [[-1,6],[1,6],[-1,12],[0,6],[1,0]]){
 let {force}=runInNewContext('(()=>{'+body+'})()',{...lib,q1:1,q2,pos1:{x:0,y:0,z:0},pos2:{x:r,y:0,z:0},minR:1e-4,k:8.99,safeNumber:x=>x});
 let label=get(el+'coulomb-law-'+dim+'/components/CoulombsLawControls.jsx');
 let key=[dim,q2,r].join('/'),newtons=label.includes('× 10⁹ N')?force.magnitude*1e9:force.newtons;
 check(key+' magnitude',newtons,r?8.99e9*1e-6*Math.abs(q2*1e-6)/r**2:null,'N');
 check(key+' type',force.direction,!r?'undefined':q2===0?'neutral':q2<0?'attractive':'repulsive');
}
let p=create({entryAngle:60,lengthM:1,massKg:1,elasticity:1});
function probe(key){const s=p.snapshot();const {lengthM:L,elasticity:a}=s.parameters;
 check(key,s.alpha,-9.81*Math.sin(s.theta)/L+60*Math.log(a)*s.omega,'rad/s²')}
probe('release');p.advance(.25);probe('250ms');check('unchanged theta',p.snapshot().theta,.7848301347005051);
p.configure({lengthM:2});probe('length');p.advance(1/240);probe('step');p.reset();probe('reset');
p.configure({elasticity:.999});p.advance(.5);probe('damped');p.restore({...p.checkpoint(),alpha:11});probe('restore from stale derivative');
p.configure({entryAngle:0});probe('equilibrium');assert.throws(()=>p.configure({lengthM:0}));
console.log(JSON.stringify(data,null,2));process.exitCode=data.every(x=>x.pass)?0:1;
