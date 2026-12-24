import {strict as assert} from 'node:assert';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const base = resolve(process.argv[2] || '.');
const file = 'src/simulations/subjects/physics/waves/surface-waves-double-slit/surfaceWaves.physics.js';
const {createWaveState, clearWave, buildDoubleSlitObstacle, stepWave, injectPulse, buildDampingMap} =
  await import(pathToFileURL(resolve(base, file)));
const w = 400, h = 240, wallX = 200;
const mask = new Uint8Array(w*h);
let cases = 0, issues = [];
for (let gap=10; gap<=100; gap++) for (let half=2;half<=40;half++) {
  buildDoubleSlitObstacle(mask, w, h, {enabled:true, wallX, thickness:3,
    slitSeparation:gap, slitSize:half});
  const free=[];
  for (let y=0;y<h;y++) {
    const i=y*w+wallX;
    assert.equal(mask[i], mask[i+2]);
    assert.equal(mask[i-1]+mask[i+3],0);
    if(mask[i])continue;
    if (!free.length || free.at(-1)[1]!==y-1) free.push([y,y]);
    else free.at(-1)[1]=y;
  }
  cases++;
  const length=Math.min(2*half+1, 2*gap-1, 2*(h/2-gap-3)+1);
  if (free.length!==2 || !free.every(([a,b],k) =>
     a>=2 && b<h-2 && b-a+1===length && (a+b)/2===h/2+(2*k-1)*gap)) issues.push({gap,half,free});
}
buildDoubleSlitObstacle(mask,w,h,{enabled:false});
assert(!mask.some(Boolean));
const probe = [];
for (const waveSpeed of [12,20]) for (const hz of [20,30,60,120]) {
  const grid=createWaveState(72,72);
  for(let i=0;i<grid.u.length;i++)grid.u[i]=grid.uPrev[i]=(i%72-36)**2;
  const n=12; // 0.2 seconds: 12 fixed ticks. No signal from grid edges at this point.
  for(let i=0;i<hz/5;i++)stepWave(grid,{waveSpeed,damping:0,sourceMode:'click'},1/hz);
  // Discrete Laplacian(x^2)=2. With equal starting planes, displacement
  // after n updates is n(n+1)*(c * dt)^2, independent of the renderer.
  const measured = Math.sqrt(grid.u[36*72+36]/(n*(n+1)))*60;
  probe.push({waveSpeed,hz,measured,time:grid.t});
}
console.log(JSON.stringify({masks:cases,invalid:issues.length,examples:issues.slice(0,2),probe}));
assert.equal(issues.length,0);
assert(probe.every(v => Math.abs(v.time-.2)<1e-10 && Math.abs(v.measured-v.waveSpeed)<1e-4));
for(const sourceMode of ['continuous','click']){
  let ref;
  for(const frames of [Array(20).fill(1/20),Array(60).fill(1/60),Array(120).fill(1/120),Array(10).fill([.009,.036,.055]).flat()]){
    const st=createWaveState(96,80);
    buildDampingMap(st);
    if(sourceMode==='click')injectPulse(st,40,40);
    for (const t of frames) stepWave(st,{sourceMode,sourceShape:'plane',waveSpeed:20,frequency:2.5,damping:.015},t);
    assert(Math.abs(st.t-1)<1e-12);
    assert(st.u.every(Number.isFinite) && st.u.some(x=>x!==0));
    if (ref) assert.deepEqual(st.u,ref);
    else ref=st.u.slice();
    stepWave(st,{waveSpeed:20},.005);
    clearWave(st);
    assert.equal(st.remainder,0);
    assert.equal(st.t,0);
    assert(!st.u.some(Boolean));
    assert.throws(()=>stepWave(st,{waveSpeed:NaN},.02));
    assert.throws(()=>stepWave(st,{waveSpeed:3},-1));
  }
}
console.log('PASS: separate, symmetric slits and fixed-step wave speed at four rates plus jitter.');
