import assert from "node:assert/strict";
import { parseStrict, verify, verifyCatalog } from "./validate.mjs";

export function mutationTests(catalog, docs, legacy) {
  const rejected = [];
  const mustFail = (name, fn, reason) => {
    assert.throws(fn, reason, name);
    rejected.push(name);
  };
  const pend = docs.find(d => d.id === "physics.mechanics.simple-pendulum");
  const force = docs.find(d => d.id === "physics.electricity.coulomb-law-3d");
  const geo = docs.find(d => d.id === "math.geometry.regular-polygons-circle");
  function mutate(name, source, update, reason) {
    const copy = structuredClone(source);
    update(copy);
    mustFail(name, () => verify(copy), reason);
  }

  mutate("wrong unit", pend, d => d.model.inputs.entryAngle.unit = "rad", /incorrect unit/);
  mutate("wrong scale", force, d => d.model.inputs.q1.scaleToInternal = 1, /conversion/);
  mutate("camera clip", force, d => d.view.camera.near = 1000, /clip order/);
  mutate("coincident charges", force, d => d.model.inputs.x2.initial = 0, /distance below/);
  mutate("static step", geo, d => d.time.stepSeconds = .1, /stepSeconds/);
  mutate("fractional side count", geo, d => d.cases[0].patch.sides = 3.4, /invalid value sides/);
  mutate("unreported field", geo, d => d.cases[0].expect.height = 1, /unknown outputs/);
  mutate("stale acceleration", pend, d => d.cases[3].expect.alpha = d.cases[0].expect.alpha, /mismatch alpha/);
  mutate("missing clock", pend, d => d.cases[0].atStep = null, /clock mismatch/);
  mutate("unvalidated key", pend, d => d.surprise = true, /additional properties/);
  mutate("unbound export", force, d => d.evidence.keys = ["units"], /evidence fields/);
  mutate("out of range", pend, d => d.model.inputs.lengthM.initial = 0, /invalid value lengthM/);
  mustFail("duplicate key", () => parseStrict('{"a":0,"a":2}'), /duplicate key/);

  mustFail("escaped duplicate", () => parseStrict('{"a":{"mass":1,"\\u006dass":2}}'), /duplicate key/);
  mustFail("nonfinite number", () => parseStrict('{"x":1e999}'), /nonfinite/);
  mutate("wrong version", geo, d => d.modelVersion = "1.0.1", /revision mismatch/);
  mutate("loosened tolerance", pend, d => d.model.outputs.alpha.absTol = 10, /too wide/);
  mutate("force in mN", force, d => d.model.outputs.magnitude.unit = "mN", /output unit/);
  mutate("unknown input", pend, d => d.cases[0].patch.mass = 1, /unknown input/);
  mutate("unsupported operation", geo, d => d.control.required.push("play"), /incorrect control/);
  mutate("missing operation", pend, d => d.control.required.pop(), /incorrect control/);
  mutate("unknown model", pend, d => d.id = "physics.mechanics.new-pendulum", /no trusted/);
  mutate("incorrect integration step", pend, d => d.time.stepSeconds = .1, /time step/);
  mutate("invalid bound", geo, d => d.model.inputs.sides.max = 1000, /incorrect max/);
  mutate("uncovered output", force, d => d.cases.forEach(c => { delete c.expect.fy; }), /untested/);
  mustFail("orphaned model", () => verifyCatalog(catalog.filter(r => r.id !== pend.id), docs, legacy), /catalog entry/);
  mustFail("duplicate catalog entry", () => verifyCatalog([...catalog, catalog[0]], docs, legacy), /duplicate catalog/);
  mustFail("duplicate profile", () => verifyCatalog(catalog, [...docs, geo], legacy), /duplicate profile/);
  mustFail("missing profile", () => verifyCatalog(catalog, docs.filter(d => d !== pend), legacy), /missing required science/);
  const newID = "physics.test.new-contract-regression";
  const extended = [...catalog, { id: newID }];
  mustFail("new model", () => verifyCatalog(extended, docs, legacy), /new ID requires/);
  mustFail("forced legacy ID", () => verifyCatalog(extended, docs, [...legacy, newID], [newID]), /missing required science/);
  mustFail("unknown required ID", () => verifyCatalog(catalog, docs, legacy, [newID]), /missing required catalog/);
  return rejected;
}
