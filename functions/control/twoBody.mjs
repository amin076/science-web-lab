// Shared browser / service kernel. This teaching model uses a scaled G and a
// softened force magnitude, not a point-mass solver for close encounters.
const id = "physics.mechanics.two-body-gravity";
const version = "esbiko-two-body-session.v1";
export const twoBodyDefaults = Object.freeze({
  m1: 100, v1: 0, ang1: 90, x1: 0, m2: 10, v2: 12, ang2: 270, x2: 10,
  G: 10, showVectors: true, showTrail: true, showCM: true, followCM: false,
});
const bounds = {
  m1: [1, 2000, "kg"], m2: [0.1, 2000, "kg"],
  v1: [0, 100, "m/s"], v2: [0, 100, "m/s"],
  x1: [-50, 50, "m"], x2: [-50, 50, "m"],
  ang1: [0, 360, "degrees"], ang2: [0, 360, "degrees"],
  G: [0.1, 50, "m³/(kg·s²), scaled"],
};
const properties = Object.fromEntries(Object.entries(twoBodyDefaults).map(([key, value]) => {
  const [minimum, maximum, description] = bounds[key] || [];
  return [key, { default: value, ...(typeof value === "boolean" ? { type: "boolean" } :
    { type: "number", minimum, maximum, description }) }];
}));
const HZ = 2400;
const STOP_METERS = 0.5;
const SOFTENING_M2 = 0.001;
const limits = { maxSimulationSeconds: 120, maxAdvanceSeconds: 2, maxCommands: 80, maxSamples: 300 };
const descriptor = {
  id, adapterVersion: version, defaults: twoBodyDefaults, limits,
  schema: { type: "object", properties, additionalProperties: false },
  units: "kg, m, s, degrees CCW from +x, N, J; scaled G in m³/(kg·s²)",
  clock: "explicit-simulation-time", stepSeconds: 1 / HZ,
  model: "Semi-implicit Euler. Force magnitude G m1 m2/(r²+0.001 m²). Stop at contact (0.5 m). Playback flag alone does not advance time.",
  history: "Last 300 points, sampled at 30 Hz within each advance plus command endpoints. Initial condition edits reset time and history.",
  transport: ["http", "mcp"], supportedMedia: { browserCanvasWebM: false, serverVideoCapture: false },
  commands: ["get_state", "get_capabilities", "configure", "advance", "step", "play", "pause", "reset", "get_trajectory"],
};
function requireValid(ok, message) {
  if (!ok) throw Object.assign(new Error(message), { status: 400, code: "INVALID_CONTROL_INPUT" });
}
function validate(patch, base) {
  requireValid(patch && typeof patch === "object" && !Array.isArray(patch), "Parameters must be an object");
  for (const [key, value] of Object.entries(patch)) {
    requireValid(Object.hasOwn(properties, key), "Unknown two-body parameter");
    const rule = properties[key];
    requireValid(rule.type === "boolean" ? typeof value === "boolean" :
      Number.isFinite(value) && value >= rule.minimum && value <= rule.maximum, "Invalid " + key);
  }
  const parameters = { ...base, ...patch };
  requireValid(Math.abs(parameters.x2 - parameters.x1) > STOP_METERS, "Initial separation must exceed 0.5 m");
  return parameters;
}
function velocity(speed, degrees) {
  const angle = degrees * Math.PI / 180;
  return { x: speed * Math.cos(angle), y: speed * Math.sin(angle) };
}
function center({ m1, m2, p1, p2 }) {
  return { x: (m1 * p1.x + m2 * p2.x) / (m1 + m2), y: (m1 * p1.y + m2 * p2.y) / (m1 + m2) };
}
export function initialTwoBodyState(p) {
  const s = {
    t: 0, m1: p.m1, m2: p.m2, G: p.G, crashed: false,
    p1: { x: p.x1, y: 0 }, p2: { x: p.x2, y: 0 },
    v1: velocity(p.v1, p.ang1), v2: velocity(p.v2, p.ang2),
  };
  s.cm = center(s);
  return s;
}
function distance(s) {
  return Math.hypot(s.p2.x - s.p1.x, s.p2.y - s.p1.y);
}
function force(s, r) {
  return s.G * s.m1 * s.m2 / (r * r + SOFTENING_M2);
}
// Mutates only the private working state. Check swept segments too, since a
// coarse browser frame can otherwise skip the entire collision region.
export function stepTwoBody(s, dt) {
  const dx = s.p2.x - s.p1.x, dy = s.p2.y - s.p1.y;
  const r = Math.hypot(dx, dy);
  if (s.crashed || r <= STOP_METERS) { s.crashed = true; return; }
  const impulse = force(s, r) * dt / r;
  s.v1.x += dx * impulse / s.m1;
  s.v1.y += dy * impulse / s.m1;
  s.v2.x -= dx * impulse / s.m2;
  s.v2.y -= dy * impulse / s.m2;
  const vx = s.v2.x - s.v1.x, vy = s.v2.y - s.v1.y;
  const speedSq = vx * vx + vy * vy;
  const approach = -(dx * vx + dy * vy);
  if (approach > 0) {
    const closest = Math.min(dt, approach / speedSq);
    if (Math.hypot(dx + closest * vx, dy + closest * vy) <= STOP_METERS) {
      const discriminant = approach ** 2 - speedSq * (r ** 2 - STOP_METERS ** 2);
      dt = Math.min(dt, (approach - Math.sqrt(Math.max(0, discriminant))) / speedSq);
      s.crashed = true;
    }
  }
  s.t += dt;
  s.p1.x += s.v1.x * dt;
  s.p1.y += s.v1.y * dt;
  s.p2.x += s.v2.x * dt;
  s.p2.y += s.v2.y * dt;
  s.cm = center(s);
}
export function twoBodyMetrics(s) {
  const v1 = Math.hypot(s.v1.x, s.v1.y), v2 = Math.hypot(s.v2.x, s.v2.y);
  return { t: s.t, v1, v2, dist: distance(s), p1: s.m1 * v1, p2: s.m2 * v2,
    pSys: Math.hypot(s.m1 * s.v1.x + s.m2 * s.v2.x, s.m1 * s.v1.y + s.m2 * s.v2.y),
    ke: (s.m1 * v1 ** 2 + s.m2 * v2 ** 2) / 2 };
}
function sample(s) {
  const { t, v1, v2, dist, ke } = twoBodyMetrics(s);
  return { t, v1, v2, dist, ke, p1: { ...s.p1 }, p2: { ...s.p2 }, cm: { ...s.cm } };
}
function initial(parameters) {
  const body = initialTwoBodyState(parameters);
  return { version, body, parameters, points: [sample(body)] };
}
function create(parameters = {}) {
  return { simulationId: id, checkpoint: initial(validate(parameters, twoBodyDefaults)),
    revision: 0, running: false, commandCount: 0, simulatedSeconds: 0, camera: {} };
}
function check(doc) {
  requireValid(doc.simulationId === id && doc.checkpoint?.version === version, "Incompatible two-body checkpoint");
}
function expose(doc) {
  check(doc);
  const s = structuredClone(doc.checkpoint.body);
  const distanceMeters = distance(s);
  return { simulationId: id, revision: doc.revision, commandCount: doc.commandCount,
    elapsedSeconds: s.t, running: doc.running, parameters: { ...doc.checkpoint.parameters },
    state: { ...s, running: doc.running, elapsedSeconds: s.t, distanceMeters,
      forceMagnitudeN: force(s, distanceMeters), metrics: twoBodyMetrics(s),
      stoppedReason: s.crashed ? "collision" : null } };
}
function advance(checkpoint, seconds) {
  const { body, points } = checkpoint;
  requireValid(!body.crashed, "Reset after collision");
  requireValid(Number.isFinite(seconds) && seconds > 0 && seconds <= limits.maxAdvanceSeconds,
    "Invalid two-body duration");
  const start = body.t, end = start + seconds;
  requireValid(end > start && end <= limits.maxSimulationSeconds, "Invalid two-body duration");
  const steps = Math.ceil(seconds * HZ);
  for (let i = 1; i <= steps; i++) {
    const dt = Math.min(1 / HZ, seconds - (i - 1) / HZ);
    if (dt > 0) stepTwoBody(body, dt);
    if (!body.crashed) body.t = i === steps ? end : start + i / HZ;
    if (i % (HZ / 30) === 0 || body.crashed || i === steps) points.push(sample(body));
    if (body.crashed) break;
  }
  if (points.length > limits.maxSamples) points.splice(0, points.length - limits.maxSamples);
}
function execute(doc, request) {
  check(doc);
  const action = request?.action;
  requireValid(descriptor.commands.includes(action), "Unsupported two-body operation");
  const read = result => ({ document: doc, result, mutation: false });
  if (action === "get_capabilities") return read(descriptor);
  if (action === "get_state") return read(expose(doc));
  if (action === "get_trajectory") {
    const limit = request.limit ?? 150;
    requireValid(Number.isInteger(limit) && limit >= 1 && limit <= limits.maxSamples, "Invalid sample limit");
    return read({ points: structuredClone(doc.checkpoint.points.slice(-limit)), units: descriptor.units });
  }
  requireValid(doc.commandCount < limits.maxCommands, "Session command limit reached");
  const next = { ...doc, checkpoint: structuredClone(doc.checkpoint),
    revision: doc.revision + 1, commandCount: doc.commandCount + 1 };
  const cp = next.checkpoint;
  if (action === "configure") {
    const p = validate(request.parameters, cp.parameters);
    if (Object.keys(bounds).some(key => p[key] !== cp.parameters[key])) {
      next.checkpoint = initial(p);
      next.running = false;
    } else cp.parameters = p;
  } else if (action === "advance" || action === "step") {
    advance(cp, action === "step" ? 1 / HZ : request.seconds);
    if (cp.body.crashed) next.running = false;
  } else if (action === "play") {
    requireValid(!cp.body.crashed, "Reset after collision");
    next.running = true;
  } else if (action === "pause") next.running = false;
  else if (action === "reset") { next.checkpoint = initial(cp.parameters); next.running = false; }
  next.simulatedSeconds = next.checkpoint.body.t;
  return { document: next, result: { action, ...expose(next) }, mutation: true };
}
export const twoBodyAdapter = { id, descriptor, create, expose, execute };
