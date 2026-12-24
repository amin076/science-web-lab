import Ajv from "ajv";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { models } from "./models.mjs";

export const folder = fileURLToPath(new URL("../../science-contracts/", import.meta.url));

// Parse once for JSON grammar and finite numbers. A second lexical pass catches duplicate
// keys (including escaped aliases) before any parsed value can be used by the checker.
export function parseStrict(source) {
  const data = JSON.parse(source, (key, value) => {
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error("nonfinite number");
    if (["__proto__", "constructor", "prototype"].includes(key)) throw new Error("reserved key");
    return value;
  });
  const stack = [];
  for (const token of source.matchAll(/"(?:[^"\\]|\\.)*"|[{}]/gu)) {
    const raw = token[0];
    if (raw === "{") stack.push(new Set());
    else if (raw === "}") stack.pop();
    else if (/^\s*:/u.test(source.slice(token.index + raw.length))) {
      const key = JSON.parse(raw);
      if (stack.at(-1).has(key)) throw new Error("duplicate key: " + key);
      stack.at(-1).add(key);
    }
  }
  return data;
}
export function read(path) {
  return parseStrict(new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(path)));
}
const schema = read(join(folder, "science.schema.json"));
const validate = new Ajv({ ownProperties: true, allErrors: true, jsonPointers: true, strictNumbers: true }).compile(schema);
function requireThat(ok, description) {
  if (!ok) throw new Error(description);
}
function equalSet(left, right, description) {
  const wanted = new Set(right);
  requireThat(wanted.size === left.length && left.every(x => wanted.has(x)) &&
    new Set(left).size === left.length, description);
}
function verifyCase(test, doc, binding, label) {
  const { inputs, outputs } = doc.model;
  const dt = doc.time.stepSeconds;
  requireThat((dt === null) === (test.atStep === null), label + " clock mismatch");
  for (const key of Object.keys(test.patch)) requireThat(Object.hasOwn(inputs,key), label + " unknown input " + key);
  for (const key of Object.keys(test.expect)) requireThat(Object.hasOwn(outputs,key), label + " unknown output " + key);
  const user = {}, internal = {};
  for (const [key, input] of Object.entries(inputs)) {
    const value = test.patch[key] ?? input.initial;
    requireThat(Number.isFinite(value) && value >= input.min && value <= input.max &&
      (input.kind !== "integer" || Number.isSafeInteger(value)), label + " invalid value " + key);
    user[key] = value;
    internal[key] = value * input.scaleToInternal + input.offsetToInternal;
    requireThat(Number.isFinite(internal[key]), label + " unit overflow " + key);
  }
  const observed = binding.run(user, test.atStep, dt);
  const expected = binding.reference(internal, test.atStep, dt);
  for (const [key, rule] of Object.entries(outputs)) {
    const reference = expected[key];
    requireThat(Number.isFinite(reference) && Number.isFinite(observed[key]) &&
      Math.abs(observed[key] - reference) <= rule.absTol, label + " model mismatch " + key);
    if (Object.hasOwn(test.expect, key)) {
      const target = test.expect[key];
      requireThat(Math.max(Math.abs(reference - target), Math.abs(observed[key] - target)) <= rule.absTol,
        label + " expected value mismatch " + key);
    }
  }
  return { atStep: test.atStep, parameters: user, values: observed };
}

export function verify(doc) {
  if (!validate(doc)) {
    throw new Error(validate.errors.slice(0, 5).map(e => e.dataPath + " " + e.message).join(", "));
  }
  requireThat(!JSON.stringify(doc).includes("TODO"), "unresolved TODO");
  for (const ref of doc.sources) {
    const url = new URL(ref.url);
    requireThat(url.protocol === "https:" && !!url.hostname && !url.username && !url.password, "source URL");
  }
  const binding = models.get(doc.id);
  requireThat(binding, "no trusted model binding: " + doc.id);
  requireThat(doc.modelVersion === binding.version, "model revision mismatch");
  requireThat(doc.time.stepSeconds === binding.step, "time step mismatch");
  requireThat(doc.view.dim === binding.dim, "view dimension mismatch");
  const camera = doc.view.camera;
  requireThat(!camera || camera.near < camera.far, "camera clip order");
  const operations = schema.properties.control.properties.required.items.enum;
  const required = binding.step === null ? operations.filter(k => !["step","play","pause"].includes(k)) : operations;
  equalSet(doc.control.required, required, "incorrect control operations");
  equalSet(doc.evidence.keys, schema.properties.evidence.properties.keys.items.enum, "missing evidence fields");
  const { inputs, outputs } = doc.model;
  equalSet(Object.keys(inputs), Object.keys(binding.inputs), "input names mismatch");
  equalSet(Object.keys(outputs), Object.keys(binding.outputs), "output names mismatch");
  for (const [key, input] of Object.entries(inputs)) {
    const spec = binding.inputs[key];
    for (const prop of ["min","max","unit","kind"])
      requireThat(spec[prop] === input[prop], "incorrect " + prop + " for " + key);
    const [target, scale] = spec.unit === "deg" ? ["rad", Math.PI / 180] :
      spec.unit === "uC" ? ["C", 1e-6] : [spec.unit, 1];
    requireThat(target === input.internalUnit && scale === input.scaleToInternal && input.offsetToInternal === 0,
      "incorrect conversion for " + key);
  }
  for (const [key, output] of Object.entries(outputs)) {
    requireThat(binding.outputs[key] === output.unit, "output unit mismatch " + key);
    requireThat(output.absTol <= binding.maxTolerance, "tolerance too wide for " + key);
  }
  const covered = new Set(doc.cases.flatMap(test => Object.keys(test.expect)));
  equalSet([...covered], Object.keys(outputs), "untested or unknown outputs");
  const steps = doc.cases.reduce((total, test) => total + (test.atStep ?? 0), 0);
  requireThat(steps <= 100000, "too many model steps");
  requireThat(binding.step === null || steps > 0, "at least one stepped sample required");
  const defaults = verifyCase({ atStep: binding.step === null ? null : 0, patch: {}, expect: {} }, doc, binding, "defaults");
  const cases = doc.cases.map((t, i) => verifyCase(t, doc, binding, "case " + (i+1)));
  return { id: doc.id, contractVersion: doc.contractVersion, modelVersion: doc.modelVersion, status: doc.status,
    units: Object.fromEntries(Object.entries(outputs).map(([k,v]) => [k,v.unit])), defaults, cases };
}

export function loadProfiles() {
  const dir = join(folder, "profiles");
  return readdirSync(dir).filter(name => name.endsWith(".json")).sort().map(name => read(join(dir,name)));
}
export function verifyCatalog(catalog, docs, legacy, requiredIDs=[]) {
  requireThat(Array.isArray(catalog) && catalog.length, "expected non-empty platform catalog");
  const ids = catalog.map(row => row?.id);
  requireThat(ids.every(id => typeof id === "string" && id.length > 0), "bad catalog ID");
  requireThat(new Set(ids).size === ids.length, "duplicate catalog ID");
  requireThat(Array.isArray(legacy) && legacy.every(id => typeof id === "string" && id.length > 0)
    && new Set(legacy).size === legacy.length, "invalid legacy list");
  const declared = docs.map(d => d.id);
  requireThat(new Set(declared).size === declared.length, "duplicate profile ID");
  for (const id of [...models.keys(), ...requiredIDs]) {
    requireThat(ids.includes(id), "missing required catalog entry: " + id);
    requireThat(declared.includes(id), "missing required science contract: " + id);
  }
  for (const id of declared) requireThat(ids.includes(id), "orphan contract: " + id);
  const warnings = ids.filter(id => !declared.includes(id)).sort();
  for (const id of warnings) requireThat(legacy.includes(id), "new ID requires a contract and model binding: " + id);
  return { verified: docs.map(verify), warnings };
}
