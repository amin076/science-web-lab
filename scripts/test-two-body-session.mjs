import assert from "node:assert/strict";
import { twoBodyAdapter as adapter, initialTwoBodyState, stepTwoBody } from "../functions/control/twoBody.mjs";
import { encodeControlCheckpoint, decodeControlCheckpoint } from "../functions/control/checkpointStorage.mjs";
import { CONTROL_SCHEMA, DEFAULT_PARAMS } from "../src/simulations/subjects/physics/mechanics/two-body-gravity/schema.js";

const checkNear = (actual, target, tolerance) =>
  assert(Math.abs(actual - target) <= tolerance, [actual, target, tolerance].join(" / "));
const replay = document => decodeControlCheckpoint(JSON.parse(JSON.stringify(encodeControlCheckpoint(document))));
const command = (doc, action, fields = {}) => adapter.execute(doc, { action, ...fields });
function update(doc, action, fields) {
  const before = structuredClone(doc);
  const { document, result, mutation } = command(doc, action, fields);
  assert(mutation);
  assert.equal(document.revision, doc.revision + 1);
  assert.deepEqual(before, doc);
  assert.deepEqual({ action, ...adapter.expose(replay(document)) }, result);
  return document;
}

const d = adapter.create();
assert.deepEqual(adapter.expose(d).parameters, DEFAULT_PARAMS);
assert.deepEqual(command(d, "get_capabilities").result, adapter.descriptor);
for (const { key, type, min, max } of CONTROL_SCHEMA) {
  const rule = adapter.descriptor.schema.properties[key];
  assert.deepEqual([rule.type, rule.minimum, rule.maximum], [type === "toggle" ? "boolean" : type, min, max]);
}
for (const bad of [{ m1: 0 }, { m2: Infinity }, { G: -1 }, { x1: 10 }, { x1: 10.5 },
  { v2: NaN }, { ang2: 361 }, { showTrail: 1 }, { constructor: 0 }, { extra: 2 }, []]) {
  assert.throws(() => adapter.create(bad), { code: "INVALID_CONTROL_INPUT" });
  assert.throws(() => command(d, "configure", { parameters: bad }), { code: "INVALID_CONTROL_INPUT" });
}
for (const seconds of [0, -1, Infinity, 2.001, NaN, "1"]) assert.throws(() => command(d, "advance", { seconds }));
for (const limit of [-1, 0, 301, 1.2]) assert.throws(() => command(d, "get_trajectory", { limit }));
assert.throws(() => command(d, "set_camera", { camera: { zoom: 2 } }));
assert.throws(() => adapter.expose({ ...d, checkpoint: { ...d.checkpoint, version: "other" } }));
assert.throws(() => command({ ...d, commandCount: 80 }, "advance", { seconds: 1 }));

const one = update(d, "step");
const oneState = command(one, "get_state").result.state;
const F = 10 * 100 * 10 / (10 ** 2 + 0.001);
checkNear(oneState.v1.x, F / 100 / 2400, 1e-14);
checkNear(oneState.p1.x, F / 100 / 2400 ** 2, 1e-14);
checkNear(oneState.t, 1 / 2400, 1e-15);
const browser = initialTwoBodyState(DEFAULT_PARAMS);
stepTwoBody(browser, adapter.descriptor.stepSeconds);
assert.deepEqual(replay(one).checkpoint.body, browser);

const config = update(one, "configure", { parameters: { m1: 200, x2: 8 } });
assert.equal(config.simulatedSeconds, 0);
const playing = update(config, "play");
assert(playing.running && !playing.simulatedSeconds);
const advanced = update(playing, "advance", { seconds: 0.25 });
assert.deepEqual(advanced, update(replay(playing), "advance", { seconds: 0.25 }));
const paused = update(advanced, "pause");
assert(!paused.running && paused.simulatedSeconds === 0.25);
const visual = update(paused, "configure", { parameters: { showVectors: false } });
assert.deepEqual(visual.checkpoint.body, paused.checkpoint.body);
const measurements = adapter.expose(visual).state;
checkNear(measurements.cm.x, 80 / 210, 2e-14);
checkNear(measurements.cm.y, -30 / 210, 2e-14);
checkNear(measurements.metrics.pSys, 120, 1e-10);
const history = command(visual, "get_trajectory", { limit: 2 });
assert(!history.mutation);
assert.equal(history.result.points.length, 2);
assert.deepEqual(history.result.points.at(-1).p2, measurements.p2);
assert.equal(update(visual, "reset").checkpoint.points.length, 1);

// Equal masses with orbital radius 5 m. Choose the speed from the softened
// acceleration, and compare the full orbit to an analytical circular solution.
const v = Math.sqrt(5 * 10 * 100 / (100 + 0.001));
let orbit = adapter.create({ m1: 100, m2: 100, v1: v, v2: v, x1: -5, x2: 5 });
const period = 2 * Math.PI * 5 / v;
for (const seconds of [2, 2, period - 4]) orbit = update(orbit, "advance", { seconds });
const final = adapter.expose(orbit).state;
const errorMeters = Math.hypot(final.p2.x - 5, final.p2.y);
assert(errorMeters < 0.0001);
for (let i = 0; i < 4; i++) orbit = update(orbit, "advance", { seconds: 2 });
assert.equal(orbit.checkpoint.points.length, 300);
assert(JSON.stringify(encodeControlCheckpoint(orbit)).length < 150000);

const headOn = adapter.create({ x1: -1, x2: 1, ang1: 0, ang2: 180, v1: 100, v2: 100 });
const collision = update(update(headOn, "play"), "advance", { seconds: 1 });
assert(!collision.running && collision.simulatedSeconds < 0.01);
checkNear(adapter.expose(collision).state.distanceMeters, 0.5, 1e-12);
assert.throws(() => command(collision, "step"));
assert.throws(() => command(collision, "play"));
assert(!update(collision, "reset").checkpoint.body.crashed);
console.log(JSON.stringify({ id: adapter.id, period, errorMeters, measurements, pass: true }));
