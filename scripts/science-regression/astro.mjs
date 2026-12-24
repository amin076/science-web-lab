#!/usr/bin/env node
// Run with Node 22+ in a trusted checkout. No network, React or WebGL dependencies.
// The canvas and R3F tests exercise the actual draw instructions with recording stubs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";

const src = resolve(process.argv[2] || process.cwd(), "src");
const read = name => readFileSync(resolve(src, name), "utf8");
const subject = "simulations/subjects/";
const kepler = subject + "astronomy/kepler/";
const bodies = subject + "astronomy/space/solar-system/";
const dataUrl = source => "data:text/javascript;base64," + Buffer.from(source).toString("base64");
// Vite's extensionless constants import and a plain JS scale table named .jsx.
async function model(file, links = {}) {
  let source = read(file);
  for (const [specifier, path] of Object.entries(links)) {
    const token = JSON.stringify(specifier);
    assert.ok(source.includes(token), "Missing import " + specifier);
    source = source.replace(token, JSON.stringify(dataUrl(read(path))));
  }
  return import(dataUrl(source));
}
const { KeplerEngine } = await model(kepler + "physics.js", { "./constants": kepler + "constants.js" });
const solar = await model("esbiko-physics/astronomy/solarSessionModel.js", {
  "../../simulations/subjects/astronomy/space/solar-system/physics/entireSolarScale.jsx":
      bodies + "physics/entireSolarScale.jsx",
  "../mechanics/simplePendulumModel.js": "esbiko-physics/mechanics/simplePendulumModel.js",
});
const { HUD_DATA } = await model(subject + "earth-science/geology/plate-tectonics/hudData.js");
const tau = 2 * Math.PI;
const near = (a, b, eps, label) =>
  assert.ok(Math.abs(a - b) <= eps, label + ": got " + a + ", expected " + b + " ± " + eps);
const scales = ["educational", "semiRealistic", "realistic"];
const checks = [];
function check(name, fn) {
  try {
    const result = fn();
    checks.push({name, pass: true, result});
  } catch (err) {
    checks.push({name, pass: false, error: err.message});
    process.exitCode = 1;
  }
}

check("Kepler uses model time across display rates, jitter and restart", () => {
  let reference;
  for (const frames of [20, 30, 60, 120, 144].map(hz => Array(hz).fill(1 / hz))
    .concat([Array(10).fill([0.009,0.036,0.055]).flat()])) {
    const k = new KeplerEngine();
    k.reset(200, 50, 90);
    const samples = frames.flatMap(dt => k.advanceFrame(dt, { showSweeps: true }));
    near(k.t, 1, 1e-10, "elapsed");
    assert.equal(samples.length, 10);
    if (reference) assert.deepEqual(k.state, reference);
    else reference = k.state;
    k.advanceFrame(0.014, { showSweeps: true });
    k.reset(200, 50, 90);
    k.advanceFrame(0.005, { showSweeps: true });
    assert.equal(k.t, 0);
    k.advanceFrame(60, { showSweeps: true });
    near(k.t, 0.25, 1e-10, "catch-up cap");
  }
  return reference;
});

check("Kepler reset clears ellipse, sectors and partial sweep on escape or radial launch", () => {
  for (const [velocity, angle, status] of [[100, 90, "ESCAPE"], [110, 90, "ESCAPE"], [50, 0, "STABLE"]]) {
    const k = new KeplerEngine();
    k.reset(200, 50, -90);
    for (let i = 0; i < 60; i++) k.update(1 / 60, {showSweeps: true});
    assert.equal(k.orbitCurve.length, 361);
    assert.ok(k.sweeps.length);
    k.reset(200, velocity, angle);
    assert.equal(k.status, status);
    assert.equal(k.orbitCurve.length, 0);
    assert.equal(k.sweeps.length, 0);
    const fresh = new KeplerEngine();
    fresh.reset(200, velocity, angle);
    assert.deepEqual(k, fresh);
  }
});

// Integrate the polygon actually submitted to ctx.fill, independent of the reported area.
function renderAreas(engine) {
  const text = read(kepler + "KeplerCanvas.jsx");
  const start = text.indexOf("if (engine.sweeps.length > 0)");
  const end = text.indexOf("if (engine.orbitCurve?.length > 1)", start);
  assert.ok(start >= 0 && end > start, "Kepler canvas path not found");
  const areas = [];
  let twiceArea, x0, y0;
  const ctx = {
    beginPath() { twiceArea = 0; },
    moveTo(x, y) { assert.equal(x, 0); assert.equal(y, 0); x0=x; y0=y; },
    lineTo(x, y) { twiceArea += x0 * y - y0 * x; x0=x; y0=y; },
    closePath() {}, fill() { areas.push(Math.abs(twiceArea) / 2); }, stroke() {},
  };
  runInNewContext(text.slice(start, end), {ctx, engine, COLORS: {}, scale: 1});
  return areas;
}
for (const [v, angle, hz] of [[50, 90, 60], [70, 90, 60], [50, -90, 30], [50, 75, 120]]) {
  check("Kepler swept path v=" + v + " angle=" + angle + " rate=" + hz, () => {
    const k = new KeplerEngine();
    k.reset(200, v, angle);
    const period = tau * 1e6 / (10000 - v*v) ** 1.5;
    const h = 200 * v * Math.sin(angle * Math.PI / 180);
    near(k.orbitParams.period, period, 1e-11, "period");
    const sectors = [];
    for (let i = 0; i < Math.ceil(hz * period); i++) {
      k.update(1 / hz, {showSweeps: true});
      const {x, y, vx, vy} = k.state;
      near((x * vy - y * vx) / h, 1, 1e-11, "specific angular momentum");
      const sector = k.sweeps.at(-1);
      if (sector && sectors.at(-1) !== sector) sectors.push(sector);
    }
    const drawn = renderAreas({sweeps: sectors});
    const ratio = Math.max(...drawn) / Math.min(...drawn);
    near(ratio, 1, 1e-9, "rendered sector max/min");
    assert.equal(drawn.length, 16);
    assert.equal(k.sweeps.length, 12);
    const expected = Math.abs(h) * period / 32;
    sectors.forEach((sector, i) => {
      near(drawn[i] / expected, 1, 1e-9, "drawn area from areal velocity");
      near(sector.area, drawn[i], 1e-8, "display vs geometry");
      near(sector.duration, period / 16, 1e-12, "window");
      if (i > 0) assert.deepEqual(sector.p1, sectors[i-1].p2);
    });
    near(k.getStats().sweepArea, expected, 1e-7, "telemetry");
    return {sectors: drawn.length, ratio};
  });
}
check("Disabling sweeps clears the unfinished interval", () => {
  const k = new KeplerEngine();
  k.reset(200, 50, 90);
  for (let i = 0; i < 30; i++) k.update(1 / 60, {showSweeps: true});
  k.update(1 / 60, {showSweeps: false});
  for (let i = 0; i < 30; i++) k.update(1 / 60, {showSweeps: true});
  assert.equal(k.sweeps.length, 0);
  for (let i = 0; i < 7; i++) k.update(1 / 60, {showSweeps: true});
  assert.equal(k.sweeps.length, 1);
});
check("Near-escape orbits retain a bounded sweep history at 60 Hz", () => {
  const k = new KeplerEngine();
  k.reset(200, 99.9, 90);
  for (let i=0; i < 60 * 56; i++) k.update(1/60, {showSweeps:true});
  assert.equal(k.sweeps.length, 12);
  for (const sector of k.sweeps) {
    assert.equal(sector.duration, 4);
    assert.ok(sector.points.length <= 242);
    near(sector.area / (200 * 99.9 * 4 / 2), 1, 1e-10, "four-second sweep area");
  }
});

// Find the first descending crossing of z=0. Both models start at periapsis,
// so twice that time is the actual period, even in the former slow V1 clock.
function periodFromPositions(body, position) {
  let lo = 0, hi = body.year / 10;
  while (position(hi)[2] > 0 && hi <= 10 * body.year) {
    lo = hi;
    hi += body.year / 10;
  }
  assert.ok(hi <= 10 * body.year, "no orbital crossing");
  for (let i=0; i<50; i++) {
    const mid = (lo + hi)/2;
    if (position(mid)[2] > 0) lo = mid;
    else hi = mid;
  }
  return lo + hi;
}
for (const scaleMode of scales) {
  const {earth, moon, mercury} = solar.solarScale(scaleMode);
  check(scaleMode + " V1 Mercury Kepler timing and one model year", () => {
    // Derive eccentric anomaly from the coordinates, compare M=E-e sin E with uniform time.
    const areas = Array(16).fill(0);
    const period = periodFromPositions(mercury, t => solar.solarPlanetPosition(mercury,t));
    let prev, maxError = 0;
    for (let i = 0; i <= 16384; i++) {
      const phase = i * period / 16384;
      const [x,,z] = solar.solarPlanetPosition(mercury, phase);
      if (prev) areas[(i - 1) >> 10] += (prev.x * z - prev.z * x) / 2;
      prev = {x, z};
      const anomaly = Math.atan2(z / mercury.orbitMinor, (x + mercury.focusOffset) / mercury.orbitMajor);
      const mean = anomaly - mercury.focusOffset / mercury.orbitMajor * Math.sin(anomaly);
      const error = mean - tau * i / 16384;
      maxError = Math.max(maxError, Math.abs(Math.atan2(Math.sin(error),Math.cos(error))));
    }
    const ratio = Math.max(...areas) / Math.min(...areas);
    near(ratio, 1, 1e-6, "Mercury swept sectors");
    near(maxError, 0, 1e-11, "mean anomaly");
    near(period, mercury.year, 1e-10, "Mercury period");
    return {ratio, period, maxError};
  });

  for (const v2 of [false, true]) check(scaleMode + (v2 ? " V2" : " V1") + " Moon to Earth orbital ratio", () => {
    const parameters = {scaleMode, ...(v2 ? {epochDays: -21.5} : {})};
    const period = periodFromPositions(earth, t => solar.solarPlanetPosition(earth,t,v2 ? 0 : undefined));
    let moonTurns = 0, earthTurns = 0, previous;
    for (let i = 0; i <= 2048; i++) {
      const p = solar.solarPositions(parameters, i * period / 2048);
      const dx = p.moon[0] - p.earth[0], dz = p.moon[2] - p.earth[2];
      const m = Math.atan2(dz, dx / Math.cos(moon.inclination * Math.PI / 180));
      const e = Math.atan2(p.earth[2], p.earth[0]);
      if (previous) {
        moonTurns += Math.atan2(Math.sin(m - previous.m), Math.cos(m - previous.m)) / tau;
        earthTurns += Math.atan2(Math.sin(e - previous.e), Math.cos(e - previous.e)) / tau;
      }
      previous = {m, e};
    }
    near(earthTurns, 1, 1e-10, "Earth turns");
    near(moonTurns, earth.year / moon.period, 1e-10, "Moon turns");
    near(period, earth.year, 1e-10, "Earth period");
    return {earthTurns, moonTurns, period};
  });
}
// Run actual body frame callbacks with a stationary session clock and moving render time.
function frame(name, data, session) {
  const text = read(bodies + "components/bodies/" + name + ".jsx");
  const start = text.indexOf("useFrame((");
  const end = text.indexOf("\n  });", start);
  assert.ok(start >= 0 && end > start, "missing frame callback " + name);
  let tick, position;
  const spin = {current:{rotation:{y:0}}};
  const target = {current:{position:{set:(...xyz) => { position=xyz; }},getWorldPosition(){}}};
  runInNewContext(text.slice(start, end + 6), {
    useFrame:fn => {tick=fn;}, sessionClock:session, session, data, speed:1,
    rotationPeriod:data.rotation, overridePosition:null, spinRef:spin, meshRef:spin,
    worldPosRef:{current:{}}, worldPos:{current:{}}, groupRef:target, onPositionUpdate:null,
    showTrails:false, solarPlanetPosition:solar.solarPlanetPosition, solarMoonPosition:solar.solarMoonPosition,
  });
  return time => {
    tick({clock:{getElapsedTime:()=>time}},1/60);
    return {position, angle:spin.current.rotation.y};
  };
}
for (const v2 of [false,true]) check((v2 ? "V2" : "V1") + " solar display vs session on pause", () => {
  const {earth, moon, sun} = solar.solarScale("educational");
  const session = {current:{phaseSeconds:moon.period/4}, v2, epochDays:v2 ? -2.75 : undefined};
  const day = session.current.phaseSeconds + (session.epochDays || 0);
  const scene = solar.solarPositions({scaleMode:"educational",epochDays:session.epochDays}, session.current.phaseSeconds);
  for (const [name, data] of [["BasePlanet",earth],["BaseMoon",moon],["Sun",sun]]) {
    const tick = frame(name,data,session);
    const initial = tick(123);
    assert.deepEqual(tick(150), initial, name + " moved while paused");
    if (name==="BaseMoon") {
      const a = day * tau / moon.period;
      near(initial.position[0], moon.orbitRadius * Math.cos(a), 1e-12, "Moon X");
      near(initial.position[2], moon.orbitRadius * Math.sin(a), 1e-12, "Moon Z");
      const expected = (v2 ? a : -a) - Math.PI/2 + moon.tidalLockOffset;
      const diff = initial.angle - expected;
      near(Math.atan2(Math.sin(diff),Math.cos(diff)), 0, 1e-12, "locked rotation");
    } else {
      if (name==="BasePlanet") assert.deepEqual(initial.position, scene.earth);
      near(initial.angle, (v2 ? day : -day) * tau / data.rotation, 1e-11, name + " rotation");
    }
  }
});
check("Solar session speed, checkpoint, legacy trajectory and scale", () => {
  const model = solar.createSolarSessionModel({speed: 10});
  model.advance(1.5);
  const state = model.snapshot(), cp = model.checkpoint();
  near(state.phaseSeconds, 15, 1e-12, "model day");
  model.configure({speed: 0});
  model.advance(1);
  assert.deepEqual(model.snapshot().positions, state.positions);
  const replay = solar.createSolarSessionModel();
  replay.restore(structuredClone(cp));
  assert.deepEqual(replay.snapshot(), state);
  assert.equal(replay.trajectory().length, 1);
  replay.configure({scaleMode: "realistic"});
  assert.equal(replay.trajectory().length, 0);
  delete cp.clockVersion;
  replay.restore(cp);
  assert.equal(replay.trajectory().length, 0, "must drop legacy mixed-clock traces");
  assert.deepEqual(replay.snapshot().positions, state.positions);
  const modern = solar.createSolarSessionModel({epochDays: 3}, true);
  modern.advance(12);
  assert.deepEqual(modern.snapshot().positions, state.positions);
  assert.throws(() => replay.configure({epochDays: 3}));
});

check("Earth descriptions identify liquid outer core as dynamo", () => {
  const get = id => HUD_DATA.find(x => x.id === id).description;
  assert.match(get("general"), /liquid metal in the outer core/i);
  assert.match(get("general"), /electric currents/i);
  assert.doesNotMatch(get("general"), /inner core creating a magnetic field/i);
  assert.match(get("outer_core"), /liquid metal.*dynamo.*magnetic field/i);
  assert.match(get("inner_core"), /solid/i);
});

console.log(JSON.stringify({suite:"astro", passed:checks.filter(x => x.pass).length, total: checks.length, checks},null,2));
