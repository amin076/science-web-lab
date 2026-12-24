// Trusted local adapters: contract files are data and cannot select implementation paths.
import { PENDULUM_SCHEMA, createSimplePendulumModel } from "../../src/esbiko-physics/mechanics/simplePendulumModel.js";
import { POLYGON_ID, POLYGON_SCHEMA, createRegularPolygonModel } from "../../src/esbiko-physics/math/regularPolygonModel.js";
import { measureCoulomb } from "../../src/simulations/subjects/physics/electricity/_shared/measureCoulomb.js";

const pendulum = "physics.mechanics.simple-pendulum";
const coulomb = "physics.electricity.coulomb-law-3d";
function fromSchema(schema, units) {
  return Object.fromEntries(Object.entries(units).map(([key, unit]) => {
    const rule = schema.properties[key];
    return [key, { kind: rule.type, unit: rule.unit ?? unit, min: rule.minimum, max: rule.maximum }];
  }));
}

function oscillator(p, count, dt) {
  // Always start the undamped reference at its own declared angle, never at a UI default.
  const model = createSimplePendulumModel({ ...p, elasticity: 1 });
  for (let i = 0; i < count; ++i) model.advance(dt);
  const { theta, omega, alpha, total, tSec } = model.snapshot();
  if (!Number.isFinite(tSec) || Math.abs(tSec - count * dt) > 1e-8) throw new Error("clock drift");
  return { theta, omega, alpha, total };
}

function polygons({ sides, radius }) {
  const { inner, outer, circle } = createRegularPolygonModel({ sides, radius }).snapshot().geometry;
  if (!(inner.area < circle.area && circle.area < outer.area)) throw new Error("area ordering");
  return { inner: inner.area, outer: outer.area, circle: circle.area };
}

function electrostatics(x) {
  const delta = ["x","y","z"].map(axis => x[axis + "2"] - x[axis + "1"]);
  const distance = Math.hypot(...delta);
  if (distance < .01) throw new Error("distance below the 0.01 m reference domain");
  // The live kernel accepts microcoulombs and returns BOTH newtons and millinewtons.
  // Vector components for charge 2 are derived by this adapter, not a remote API.
  const force = measureCoulomb(x.q1, x.q2, distance);
  const sign = Math.sign(x.q1 * x.q2);
  if (!force.valid || force.direction !== ["attractive","neutral","repulsive"][sign + 1] ||
      force.magnitude !== force.newtons * 1000) throw new Error("inconsistent scalar force");
  const [fx, fy, fz] = delta.map(v => sign * force.newtons * v / distance);
  return { distance, magnitude: force.newtons, fx, fy, fz };
}

// A second calculation in internal units guards against self-consistent fixture drift.
function oscillatorReference({ lengthM: L, massKg, entryAngle: start }, count, dt) {
  let theta = start, omega = 0;
  for (let i = 0; i < count; ++i) {
    omega -= 9.81 / L * Math.sin(theta) * dt;
    theta += omega * dt;
  }
  return { theta, omega, alpha: -9.81 / L * Math.sin(theta),
    total: massKg * (.5 * (L * omega) ** 2 + 9.81 * L * (1 - Math.cos(theta))) };
}
function polygonReference({ sides: n, radius: r }) {
  const a = Math.PI / n;
  return { inner: n * r ** 2 * Math.sin(a) * Math.cos(a),
    outer: n * r ** 2 * Math.tan(a), circle: Math.PI * r ** 2 };
}
function forceReference(x) {
  const dx = x.x2 - x.x1, dy = x.y2 - x.y1, dz = x.z2 - x.z1;
  const distance = Math.sqrt(dx*dx + dy*dy + dz*dz);
  const signed = 8.99e9 * x.q1 * x.q2 / distance ** 2;
  return { distance, magnitude: Math.abs(signed), fx: dx * signed / distance,
    fy: dy * signed / distance, fz: dz * signed / distance };
}

const coordinates = Object.fromEntries(["q1","q2","x1","x2","y1","y2","z1","z2"].map(key => {
  const max = { q: 10, x: 8, y: 5, z: 8 }[key[0]];
  return [key, { kind: "number", unit: key[0] === "q" ? "uC" : "m", min: -max, max }];
}));
export const models = new Map([
  [pendulum, {
    version: "1.0.0", step: 1/240, dim: "2D", maxTolerance: 1e-10,
    inputs: fromSchema(PENDULUM_SCHEMA, { lengthM: "m", massKg: "kg", entryAngle: "deg" }),
    outputs: { theta: "rad", omega: "rad/s", alpha: "rad/s^2", total: "J" },
    run: oscillator, reference: oscillatorReference,
  }],
  [POLYGON_ID, {
    version: "1.0.0", step: null, dim: "2D", maxTolerance: 1e-6,
    inputs: fromSchema(POLYGON_SCHEMA, { sides: "1", radius: "u" }),
    outputs: { inner: "u^2", outer: "u^2", circle: "u^2" },
    run: polygons, reference: polygonReference,
  }],
  [coulomb, {
    version: "1.0.0", step: null, dim: "3D", maxTolerance: 1e-10,
    inputs: coordinates, outputs: { distance: "m", magnitude: "N", fx: "N", fy: "N", fz: "N" },
    run: electrostatics, reference: forceReference,
  }],
]);
