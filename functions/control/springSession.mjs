import {springAt, springDefaults} from "./springMass.mjs";

const id = "physics.mechanics.spring-mass";
const bounds = {
  mass: [0.1, 10, "kg"], k: [1, 100, "N/m"], damping: [0, 2, "N s/m"],
  displacement: [-5, 5, "m"], velocity: [-10, 10, "m/s"],
};
const properties = Object.fromEntries(Object.entries(springDefaults).map(([key, value]) => {
  if (typeof value === "boolean") return [key, {type: "boolean", default: value}];
  const [minimum, maximum, description] = bounds[key];
  return [key, {type: "number", minimum, maximum, description, default: value}];
}));
const Hz = 60;
const limits = {maxCommands: 80, maxAdvanceSeconds: 2, maxSimulationSeconds: 120, maxSamples: 300};
const descriptor = {
  id, adapterVersion: "esbiko-spring-session.v1", execution: "server", requiresOpenView: false,
  schema: {type: "object", properties, additionalProperties: false}, defaults: springDefaults,
  commands: ["get_state", "get_capabilities", "configure", "advance", "step", "play", "pause", "reset", "set_camera", "get_trajectory"],
  transport: ["http", "mcp"], supportedMedia: {browserCanvasWebM: true, serverVideoCapture: false},
  clock: "explicit-simulation-time", stepSeconds: 1 / Hz, limits,
  units: "Mass kg, stiffness k N/m, damping N s/m, displacement m (positive down from equilibrium), velocity m/s, acceleration m/s², energyJ J, t seconds.",
  model: "Exact linear viscously damped oscillator. Input bounds apply to edits only. Displacement and velocity in a read are current values. Reset restores their last explicit settings.",
  protocol: "Play arms playback. Use advance or step to move the clock, then pause and read the same session. Reads and elapsed wall time do not advance the model. Configuration pauses at the current time.",
  history: "Up to 300 recent samples at 60 Hz plus command endpoints. Physical edits begin a new series.",
  cameraMode: "plane", cameraControls: "Zoom 1–4. Pan with x/y in [-1,1] when zoomed. Zoom 1 restores the original view.",
};

function invalid(message) {
  throw Object.assign(new Error(message), {code: "INVALID_CONTROL_INPUT", status: 400});
}
function object(p) {
  return p && Object.getPrototypeOf(p) === Object.prototype;
}
function check(patch, allowEmpty = false) {
  if (!object(patch) || (!allowEmpty && !Object.keys(patch).length)) invalid("Expected spring parameters");
  for (const [key, value] of Object.entries(patch)) {
    if (!Object.hasOwn(properties, key)) invalid("Unknown spring parameter " + key);
    const {type, minimum, maximum} = properties[key];
    if (typeof value !== type || (type === "number" && (!Number.isFinite(value) || value < minimum || value > maximum))) {
      invalid("Invalid spring parameter " + key);
    }
  }
}
function metrics({mass, k, damping, displacement, velocity}) {
  return {
    acceleration: -(k * displacement + damping * velocity) / mass,
    energyJ: (k * displacement ** 2 + mass * velocity ** 2) / 2,
  };
}
function point(parameters, t) {
  const {displacement, velocity} = parameters;
  return {t, displacement, velocity, ...metrics(parameters)};
}
function create(parameters = {}) {
  check(parameters, true);
  const p = {...springDefaults, ...parameters};
  const initial = {displacement: p.displacement, velocity: p.velocity};
  return {
    simulationId: id, revision: 0, commandCount: 0, running: false, simulatedSeconds: 0,
    camera: {x: 0, y: 0, zoom: 1},
    checkpoint: {parameters: p, initial, points: [point(p, 0)]},
  };
}
function expose(doc) {
  const {running, revision, commandCount} = doc;
  const elapsedSeconds = doc.checkpoint.points.at(-1).t;
  const {parameters, initial} = doc.checkpoint;
  return {
    simulationId: id, execution: "server", revision, commandCount, running, elapsedSeconds,
    camera: {...doc.camera}, cameraMode: "plane", parameters: {...parameters},
    state: {parameters: {...parameters}, initial: {...initial}, running, elapsedSeconds, ...metrics(parameters)},
  };
}
function execute(doc, request) {
  const {action} = request;
  if (!descriptor.commands.includes(action)) invalid("Unsupported spring operation");
  const read = result => ({document: doc, result, mutation: false});
  if (action === "get_state") return read(expose(doc));
  if (action === "get_capabilities") return read(descriptor);
  const {parameters, initial, points} = doc.checkpoint;
  if (action === "get_trajectory") {
    const limit = request.limit ?? 150;
    if (!Number.isInteger(limit) || limit < 1 || limit > limits.maxSamples) invalid("Invalid sample limit");
    return read({points: points.slice(-limit), units: descriptor.units});
  }
  if (doc.commandCount >= limits.maxCommands) invalid("Session command limit reached");
  const time = points.at(-1).t;
  const next = {...doc, simulatedSeconds: time, revision: doc.revision + 1, commandCount: doc.commandCount + 1};
  switch (action) {
    case "play": case "pause":
      next.running = action === "play";
      break;
    case "configure": {
      const patch = request.parameters;
      check(patch);
      const updated = {...parameters, ...patch}, reset = {...initial};
      for (const key of Object.keys(initial)) if (Object.hasOwn(patch, key)) reset[key] = patch[key];
      const changed = Object.keys(patch).some(k => Object.hasOwn(bounds, k) && patch[k] !== parameters[k]);
      next.checkpoint = {parameters: updated, initial: reset, points: changed ? [point(updated, time)] : points};
      next.running = false;
      break;
    }
    case "advance": case "step": {
      const dt = action === "step" ? descriptor.stepSeconds : request.seconds;
      if (!Number.isFinite(dt) || dt <= 0 || dt > limits.maxAdvanceSeconds) invalid("Invalid simulation duration");
      const end = time + dt;
      if (end <= time || end > limits.maxSimulationSeconds) invalid("Invalid simulation duration");
      // Evaluate from one origin, never iteratively integrate the display samples.
      const samples = points.slice();
      for (let i = 1; i / Hz < dt; i++) {
        samples.push(point({...parameters, ...springAt(parameters, i / Hz)}, time + i / Hz));
      }
      const updated = {...parameters, ...springAt(parameters, dt)};
      if (!Number.isFinite(metrics(updated).energyJ)) invalid("Spring energy exceeds numeric range");
      samples.push(point(updated, end));
      next.checkpoint = {parameters: updated, initial, points: samples.slice(-limits.maxSamples)};
      next.simulatedSeconds = end;
      break;
    }
    case "reset": {
      const restored = {...parameters, ...initial};
      next.running = false;
      next.simulatedSeconds = 0;
      next.checkpoint = {parameters: restored, initial, points: [point(restored, 0)]};
      break;
    }
    case "set_camera": {
      const patch = request.camera;
      if (!object(patch) || !Object.keys(patch).length) invalid("Camera patch required");
      for (const [key, val] of Object.entries(patch)) {
        if (!["x", "y", "zoom"].includes(key) || !Number.isFinite(val) ||
            (key === "zoom" ? val < 1 || val > 4 : Math.abs(val) > 1)) invalid("Invalid plane view");
      }
      next.camera = {...doc.camera, ...patch};
      if (next.camera.zoom === 1) {
        if (patch.x || patch.y) invalid("Zoom in before panning");
        next.camera = {x: 0, y: 0, zoom: 1};
      }
      break;
    }
  }
  return {document: next, result: {action, ...expose(next)}, mutation: true};
}
export const springAdapter = {id, descriptor, create, expose, execute};
