import assert from 'node:assert/strict';
import profiles from '../../src/platform/lab/activities.json' with {type:'json'};
import receipt from '../../functions/api/data/labStandard.generated.json' with {type:'json'};
import stamp from '../../src/platform/lab/version.generated.json' with {type:'json'};
import {evaluate,calculations,samplesFor} from '../../src/platform/lab/checks.js';
import {createBook,restoreBook,toCsv,attachReadings,takeReading,hasReading,addRow} from '../../src/platform/lab/measurements.js';

// Closed-form reference points. These do not qualify the live model.
const cases={
 'kepler-lab':[4,8], 'earth-orbit-lab':[400,92.414303],
 'satellites-telescopes':[42164,23.934338], 'solar-system':[9,27],
 'solar-system-v2':[0.1,0.9],'ambient-pattern-studio':[8,45],
 'plate-tectonics':[1,10],'evolution-of-life':[66,0],'fractals-2d':[2,56.25],
 'regular-polygons-circle':[6,2.59807621], doppler:[60,533.286219],
 'sound-waves':[436,4],'spatial-audio':[4,0.25],'moon-lander':[5,8.1],
 circuits:[899,10],'coulomb-law-2d':[2,2247.5],'coulomb-law-3d':[10,89.9],
 'archimedes-principle':[1500,100],'circular-motion':[4,32],collision:[0.5,1.5],
 'compound-pendulum':[1.5,2.00606668],'gearbox-differential-3d':[120,80],
 'gravity-comparison':[20,2.01927511],gyroscope:[100,0.251136],
 'html-reference-projectile':[30,35.3119431], projectile:[45,40.7747197],
 'pulley-system':[100,0],seesaw:[1,98.1],'simple-pendulum':[4,4.01213336],
 'simple-projectile':[90,0],'spring-mass':[20,1.40496295],
 'two-body-gravity':[1,1],'lens-mirror-2d':[20,20],'lens-mirror-3d':[60,12],
 microscope:[400,450],'microscope-telescope':[20,10], gas:[300,100],
 'coupled-pendulums-cord':[1,2.00606668],'multi-source-interference':[0.5,0],
 'string-wave-lab':[3,2],'surface-waves-double-slit':[3,6]
};
assert.equal(receipt.revision,stamp.revision);
assert.match(stamp.revision,/^[a-f0-9]{64}$/);
const all=Object.values(profiles);
const key=p=>p.id.split('.').at(-1);
for(const set of [calculations,cases])assert.deepEqual(Object.keys(set).sort(),all.map(key).sort());
let checks=0, boundaries=0;
for(const p of all) {
  const [x,target]=cases[key(p)];
  const {lo,hi}=p.exercise;
  assert(Math.abs(evaluate(p,x)-target)<1e-6,p.id);
  const samples=samplesFor(p);
  assert.equal(samples[0].x,lo);assert.equal(samples.at(-1).x,hi);
  assert(samples.every(({x,y},i)=>Number.isFinite(y)&&(!i||x>samples[i-1].x)));
  for(const invalid of [lo-1,hi+1,NaN,Infinity,String(lo),null]){
    assert.throws(()=>evaluate(p,invalid));boundaries++;
  }
  const book=addRow(createBook(p,stamp.revision),{kind:'reference',x,y:evaluate(p,x)});
  const restore=b=>restoreBook(p,stamp.revision,JSON.stringify(b));
  assert.equal(restore(book).notes[0].x,x);
  assert.throws(()=>restore({...book,version:'stale'}));
  assert.throws(()=>restore({...book,id:'unknown'}));
  assert.throws(()=>restore({...book,notes:[{...book.notes[0],y:target+1}]}));
  assert.throws(()=>restore({...book,notes:[{...book.notes[0],revision:2}]}));
  assert.throws(()=>restore({...book,notes:[{...book.notes[0],kind:'unrecognized'}]}));
  checks++;
}
const p=profiles['physics.mechanics.simple-pendulum'];
const f=addRow(createBook(p,'A'),{kind:'manual',text:' =B9,"value"\n۲'});
assert(toCsv(f).includes('"\' =B9,""value""\n۲"'));
const tool={name:p.prefix+'_get_state',execute:async()=>JSON.stringify({ok:true,data:{value:0,secret:'skip',nested:{email:'omit',x:42}}})};
const a=new AbortController(),b=new AbortController();
attachReadings([tool],a.signal);
assert(hasReading(p));
const old=takeReading(p);
attachReadings([{...tool}],b.signal);a.abort();
await assert.rejects(old,/changed/);
assert(hasReading(p));
assert.deepEqual((await takeReading(p)).data,{value:0,nested:{x:42}});
b.abort();assert(!hasReading(p));await assert.rejects(takeReading(p));
const c=new AbortController();
attachReadings([{...tool,execute:()=>({ok:true,data:{value:NaN}})}],c.signal);
await assert.rejects(takeReading(p));c.abort();
console.log(JSON.stringify({checks,boundaries,bookRoundTrips:checks,rejectedBookChanges:5*checks,readerAndCsv:'pass'}));
