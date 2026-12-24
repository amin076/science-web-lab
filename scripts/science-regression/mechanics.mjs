// Offline solver tests. Use: node scripts/science-regression/mechanics.mjs [repo-root]
// Model inputs are SI. The frame callback probes use drawing doubles, not a browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";

const root = resolve(process.argv[2] || ".", "src/simulations/subjects/physics/mechanics");
const load = (p) => import(pathToFileURL(resolve(root, p)).href);
const source = (p) => readFileSync(resolve(root, p), "utf8");
function between(text, start, end) {
  const i = text.indexOf(start), j = text.indexOf(end, i + start.length);
  assert(i >= 0 && j > i, "Review component binding: " + start);
  return text.slice(i, j);
}
const beamModel = await load("seesaw/physics.js");
const { sampleGyroscope, stepGyroscope } = await load("gyroscope/physics.js");
const { computeForces, statusFrom, stepPulley, getGeometry, getRopeSystem } =
  await load("pulley-system/physics.js");

let count = 0;
function test(title, fn) {
  fn();
  count += 1;
  console.log("PASS", title);
}
function close(x, y, tolerance = 1e-10) {
  assert(Number.isFinite(x) && Math.abs(x - y) <= tolerance, x + " != " + y);
}

const beam = Object.freeze({
  angle: 0, angularVelocity: 0, plankMass: 10, plankThickness: 0.2,
  fulcrumHeight: 2, leftArmLength: 3, rightArmLength: 3,
});
const pivot = {x: 500, y: 390};
const loadAt = (mass, position) => ({mass, position, placed: true});
const loads = [loadAt(20, -2), loadAt(15, 1), {...loadAt(20, 3), placed: false}];
const { measureSeesaw, stepSeesaw, constrainBeam, canvasPoint, dragPosition } = beamModel;
const beamSource = source("seesaw/SeesawSimulator.jsx");

test("seesaw: torque, inertia, positive rotation and heavier side descending on canvas", () => {
  const m = measureSeesaw(beam, loads, 0, 0);
  close(m.netTorque, 245);
  close(m.totalInertia, 125);
  const next = stepSeesaw(beam, loads, 0, 0, 1 / 60);
  assert(next.angle > 0 && next.angularVelocity > 0);
  // Close to horizontal, gravity changes only at second order in angle.
  close(next.angle,0.5*(245/125)/60**2,1e-10);
  // Call the actual drawing routine and record its transform and load coordinates.
  const render = runInNewContext(
    between(beamSource, "function getWeightCoords", "function drawArrow") +
    between(beamSource, "const handleRender =", "\n  return (\n    <div className=\"flex gap-6") +
    "\nhandleRender", {
      ...beamModel, useCallback: (fn) => fn, seesawData: next, allWeights: loads,
      selectedWeight: null, showVectors: false, showInfo: false, damping: 0, friction: 0,
      fulcrumPosition: pivot, METER_TO_PIXEL: 80, WORLD_HEIGHT: 600, WORLD_WIDTH: 1000,
      FLOOR_Y_OFFSET: 50,
    },
  );
  const translations = [], rotations = [];
  render(new Proxy({
    translate: (x,y) => translations.push({x,y}),
    rotate: (r) => rotations.push(r),
    createLinearGradient: () => ({addColorStop(){}}),
  }, {get: (o,k) => o[k] ?? (() => {})}));
  assert.equal(translations.length, 3);
  assert(translations[1].y > 382 && translations[2].y < 382);
  assert.equal(rotations.length, 3);
  for (const rotation of rotations) close(rotation, -next.angle);
});
test("seesaw: parallel-axis inertia and asymmetric plank torque", () => {
  const shifted = {...beam, leftArmLength: 2, rightArmLength: 4};
  const m = measureSeesaw(shifted, [], 0, 0);
  close(m.netTorque, -98);
  close(m.totalInertia, 40);
  close(m.rightTorque, 98);
  close(measureSeesaw({...shifted, angle: Math.PI/3}, [], 0, 0).netTorque, -49);
  const next = stepSeesaw(shifted, [], 0, 0, 1/60);
  assert(canvasPoint(4, next, pivot, 80).y > pivot.y);
});
test("seesaw: balance, static friction, zero losses and frame-rate consistency", () => {
  const balanced = [loadAt(20, -1), loadAt(10, 2)];
  close(stepSeesaw(beam, balanced, 0, 0, 1).angle, 0);
  close(stepSeesaw(beam, [loadAt(1, 1)], 0, 0.25, 1).angle, 0);
  const ends = [];
  for (const hz of [30,60,120]) {
    let coast = {...beam, angularVelocity: 0.1}, falling = beam;
    for (let i = 0; i < hz / 2; i++) {
      coast = stepSeesaw(coast, [], 0, 0, 1 / hz);
      falling = stepSeesaw(falling, loads, 0, 0, 1 / hz);
    }
    close(coast.angularVelocity, 0.1);
    close(coast.angle, 0.05);
    ends.push(falling.angle);
  }
  close(ends[0], ends[1]); close(ends[1], ends[2]);
});
test("seesaw: floor at the correct lower corner and inverse drag transform", () => {
  const b = {...beam, leftArmLength: 2, rightArmLength: 4,fulcrumHeight: 1};
  const base = {x: 500, y: 470};
  for (const sign of [-1,1]) {
    const q = constrainBeam({...b, angle: 1.5 * sign, angularVelocity: sign}, 0.2);
    const edge = sign > 0 ? -2 : 4;
    close(canvasPoint(edge, q, base, 80, -0.1).y, 550);
    close(q.angularVelocity, -0.2 * sign);
    for (const d of [-2,-1,0,1,4]) {
      close(dragPosition(canvasPoint(d,q,base,80,0.1), q, base,80), d);
    }
    close(dragPosition(canvasPoint(edge * 2,q,base,80),q,base,80), edge);
  }
});

test("seesaw: settled contact, release and CSS letterboxing", () => {
  const settled = stepSeesaw(beam,loads,0,0,4);
  close(settled.angularVelocity,0);
  close(settled.angularAcceleration,0);
  close(canvasPoint(-3,settled,pivot,80,-0.1).y,550);
  const reverse = stepSeesaw(settled,[loadAt(20,2)],0,0,1/60);
  assert(reverse.angularVelocity < 0 && reverse.angle < settled.angle);
  for (const [width, height, x, y] of [[500,600,170,446],[1200,600,440,487]]) {
    const pos = beamModel.pointerInCanvas({clientX:x,clientY:y},
      {left:0,top:105,width,height},1000,600);
    close(pos.x,340);
    close(pos.y,382);
  }
});

const gyro = Object.freeze({mass:1,diskRadius:0.25,spinSpeed:50,tilt:60,rodLength:0.4});
test("gyroscope: steady azimuth and torque at four elevations and two spins", () => {
  for (const speed of [25,50]) for (const tilt of [0,30,60,85]) {
    const q = sampleGyroscope({...gyro, spinSpeed:speed, tilt});
    close(q.I, 0.03125);
    close(q.L, 0.03125 * speed);
    close(q.tau, 0.7848 * Math.cos(tilt * Math.PI / 180));
    close(q.Omega, 25.1136 / speed);
    close(q.Omega * q.L * Math.cos(q.currentTilt), q.tau);
    close(q.KE, 0.015625 * speed * speed);
    close(q.PE, 0.7848 * Math.sin(q.currentTilt));
  }
});
test("gyroscope: mass dependence, steady tilt and no fictitious rate at zero spin", () => {
  close(sampleGyroscope({...gyro,mass:2}).Omega,0.251136);
  for (const spinSpeed of [0,0.01,1]) {
    const p = {...gyro,spinSpeed};
    const q = stepGyroscope(sampleGyroscope(p), p, 1);
    assert.equal(q.Omega, null); assert.equal(q.validity, "unavailable"); close(q.prec,0);
  }
  assert.equal(sampleGyroscope({...gyro,spinSpeed:10}).validity, "slow");
  assert.equal(sampleGyroscope(gyro).validity, "fast");
  assert.equal(sampleGyroscope({...gyro,tilt:90}).Omega, null);
  for (const hz of [30,60,120]) {
    let q = sampleGyroscope(gyro);
    for(let i=0;i<hz;i++) q = stepGyroscope(q,gyro,1/hz);
    close(q.prec,0.502272); close(q.spin,50); close(q.t,1); close(q.tilt,60);
    assert.deepEqual(stepGyroscope(q,gyro,0),q);
  }
});
test("gyroscope: component updates all three rotations, pauses and resets the scene", () => {
  const src = source("gyroscope/GyroscopeSimulation.jsx");
  const refs = [], frameRef = {current:sampleGyroscope(gyro)}, samplesRef = {current:[]};
  let frame, index, displayed;
  const bind = runInNewContext("(running) => { " +
    between(src, "const outerRef = useRef();", "\n  return (\n    <GyroModel") + " }",
    {
      useRef: value => refs[index++] ??= {current:value},
      useFrame: cb => { frame = cb; },
      params:gyro, frameRef, samplesRef, stepGyroscope, DEFAULT_CHART_CONFIG:{sampleRate:20,maxPoints:200},
      setPhysicsState: value=>{displayed=value;}, setChartData:()=>{}, pushCapped:(a,x)=>a.push(x),
    });
  function render(running) {
    // React keeps each hook slot stable between renders.
    index = 0;
    bind(running);
  }
  render(true);
  for (let i=0;i<3;i++) refs[i].current = {rotation:{}};
  for(let i=0;i<60;i++) frame({},1/60);
  close(refs[0].current.rotation.y,0.502272);
  close(refs[1].current.rotation.z,Math.PI/3);
  close(refs[2].current.rotation.x,50);
  render(false);
  frame({},1/60);
  close(displayed.t,1); close(displayed.tilt,60);
  frameRef.current = sampleGyroscope(gyro);
  frame({},1/60);
  close(refs[0].current.rotation.y,0); close(refs[2].current.rotation.x,0);
});

const pulley = {config:"bt2",loadMass:10,g:10,efficiency:1,effortForce:25,damping:0};
const state = {t:0,y:5,yMin:1.8,yMax:9,v:0};
test("pulley: 12 equilibria and opposite end travel", () => {
  for (const [i,config] of ["fixed","movable","bt_luff","bt2","bt_gyn","bt3"].entries()) {
    for (const efficiency of [1,0.8]) {
      const effortForce=100/((i+1)*efficiency);
      const p={...pulley,config,efficiency,effortForce};
      const q=computeForces(state,p);
      close(q.F_hold,effortForce);
      close(q.a,0);
      const effort=y=>getRopeSystem(p,getGeometry(800,y,5)).effort.y;
      close(effort(4)-effort(5),i+1);
    }
  }
});
test("pulley: velocity determines direction during deceleration and at reversal", () => {
  for (const [v,effortForce,direction] of [[-1,10,"Lifting"],[1,40,"Lowering"]]) {
    const p={...pulley,effortForce};
    const q={...state,v};
    const f=computeForces(q,p);
    close(f.a,-6*v);
    assert.equal(statusFrom({...q,a:f.a},f),direction);
    let s=q;
    for(let i=0;i<9;i++) s=stepPulley(s,p,1/60);
    assert.equal(s.status,direction);
    s=stepPulley(s,p,1/60); assert.equal(s.status,"At rest");
    s=stepPulley(s,p,1/60); assert.notEqual(s.status,direction);
  }
});
test("pulley: hard stops, release and no numerical reversal under high damping", () => {
  const drop={...pulley,effortForce:0}, lift={...pulley,effortForce:50};
  const floor=stepPulley({...state,y:8.999,v:2},drop,1/60);
  const top=stepPulley({...state,y:1.801,v:-2},lift,1/60);
  assert.equal(floor.status,"Landed"); assert.equal(top.status,"Upper stop");
  close(floor.a,0); close(top.a,0);
  close(floor.reactionDown,-100); close(top.reactionDown,100);
  close(floor.netDown,0); close(top.netDown,0);
  assert.equal(stepPulley(floor,lift,1/60).status,"Lifting");
  assert.equal(stepPulley(top,drop,1/60).status,"Lowering");
  const damp=stepPulley({...state,v:1},{...drop,g:0,loadMass:1,damping:200},1/60);
  close(damp.v,Math.exp(-200/60));
  close(damp.y,5+(1-Math.exp(-200/60))/200);
  assert.equal(damp.status,"Lowering");
});
const {renderScene} = await load("pulley-system/render.js");
test("pulley: upward travel reduces canvas y and effort remains visible with a long pull", () => {
  const p={...pulley,config:"bt3",showForces:true};
  const draw=(y, params=p)=>{
    const geometry=getGeometry(800,y,7);
    const loadState={...state,y};
    const labels=[], positions=[];
    const gradient=()=>({addColorStop(){}});
    const ctx=new Proxy({
      createLinearGradient:gradient, createRadialGradient:gradient,
      translate:(x,y)=>positions.push({x,y}),
      fillText:(label,x,y)=>labels.push({label,x,y}),
    }, {get:(o,k)=>o[k]??(()=>{})});
    renderScene(ctx,800,600,params,loadState,computeForces(loadState,params),
      geometry,getRopeSystem(params,geometry),0,140);
    return {load:positions.at(-1),labels};
  };
  const before=draw(7), after=draw(3);
  close(before.load.y-after.load.y,200);
  const effort=after.labels.find(item=>item.label.startsWith("T="));
  assert(effort && effort.y<600 && effort.label.includes("↓"));
  for (const config of [{...p,showForces:false},{...p,effortForce:0}]) {
    assert(!draw(3,config).labels.some(item=>item.label.startsWith("T=")));
  }
});
console.log("PASS mechanics:", count, "test groups across three simulations");
