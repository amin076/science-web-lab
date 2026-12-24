// "keys" come from the generated lab manifest. Additional schema entries are
// native controls not represented by the original launch-only URL contract.
const flag = { type: "boolean" };
const number = (minimum, maximum) => ({ type: "number", minimum, maximum });
const worlds = [
  "sun", "mercury", "venus", "earth", "moon", "mars", "phobos", "deimos",
  "jupiter", "io", "europa", "ganymede", "callisto", "saturn", "titan",
  "enceladus", "uranus", "neptune", "triton", "pluto",
];
const loadControls = {};
for (let id = 1; id <= 6; id++) {
  loadControls[`weight${id}Position`] = number(-5, 5);
  loadControls[`weight${id}Placed`] = flag;
}

export const mechanics = {
  "physics.mechanics.circular-motion": {
    probe: { radius: 90 },
    keys: ["radius", "omega0", "alpha", "mass"],
    playback: true, advance: true,
    properties: {
      theta0: number(-6.283185307, 6.283185307),
      showVectors: flag, showProjections: flag, showAngle: flag, showComponents: flag,
    },
    notes: "Metres, radians, seconds, kg. Changing physical inputs restarts the motion. Instantaneous period is null at near-zero angular speed.",
  },
  "physics.mechanics.collision": {
    probe: { restitution: 0.6 },
    keys: ["restitution", "timeScale", "p1Mass", "p1Vx", "p1Vy", "p2Mass", "p2Vx", "p2Vy"],
    playback: true, advance: true,
    properties: { showVectors: flag, showComponents: flag, showImpactLine: flag },
    notes: "Edit current velocities (m/s) and masses (kg). Positions and radii in canvas pixels, 60 px/m, positive y down. Reset restores opening conditions.",
  },
  "physics.mechanics.gravity-comparison": {
    probe: { freeFallHeight: 65 },
    keys: ["mode", "freeFallHeight", "projectileSpeed", "projectileAngleDeg"],
    playback: true, advance: true,
    properties: {
      selectedWorldId: { type: "string", enum: worlds },
      ...Object.fromEntries(worlds.map((id) => ["enable_" + id, flag])),
      showTrails: flag, showGrid: flag, showLabels: flag, showHeightLines: flag,
      scale: number(0.12, 5), panX: number(-5000, 5000), panY: number(-5000, 5000),
    },
    notes: "Uniform surface gravity per world, SI units and degrees. Changing launch or enabled worlds restarts motion. Impact times sampled by frame. Reset restores the default worlds.",
  },
  "physics.mechanics.gyroscope": {
    probe: { spinSpeed: 30 },
    keys: ["spinSpeed", "tilt", "mass", "showVectors", "showTrail"],
    properties: { showAnalysis: flag },
    playback: true, advance: true,
    notes: "Disk mass kg, spin rad/s, tilt degrees from horizontal. Steady fast-spin estimate only. Check validity before using Omega (rad/s).",
  },
  "physics.mechanics.projectile": {
    probe: { gravity: 5 },
    keys: ["gravity", "airResistance", "selectedObject", "x", "y", "vx", "vy"],
    playback: true, advance: true,
    properties: { ax: number(-10, 10), parcelAttached: flag, showTrails: flag, showInfo: flag },
    notes: "SI, linear drag in 1/s. Edits target selectedObject at current time. ax is powered acceleration for plane or car. Set parcelAttached=false to release the parcel and then play. Attached parcel follows plane. Reset restores object positions and selects the ball.",
  },
  "physics.mechanics.pulley-system": {
    probe: { effortForce: 200 },
    keys: ["config", "loadMass", "effortForce", "g", "efficiency", "damping", "showForces"],
    playback: true, advance: true,
    notes: "SI. Y increases downwards. Configuration starts the load at rest on the table. Reset restores opening parameters.",
  },
  "physics.mechanics.seesaw": {
    probe: { plankMass: 15 },
    keys: ["fulcrumHeight", "leftArmLength", "rightArmLength", "plankMass", "damping", "friction"],
    playback: true, advance: true,
    properties: { ...loadControls, showVectors: flag, showInfo: flag },
    notes: "Weights 1–6 are 20, 15, 5, 10, 25, 30 kg. Select position along the beam in metres from pivot (left negative) and set Placed=true. Read torques in N m and angle in radians. Reset levels the beam.",
  },
  "physics.mechanics.simple-projectile": {
    probe: { launchSpeed: 25 },
    keys: ["launchSpeed", "angleDeg", "launchHeight", "gravity", "speed", "zoom", "panX", "panY", "grid", "hudVisible",
      "velocityVector", "velocityComponents", "airResistance", "massKg", "radiusM", "airDensity", "dragCoefficient"],
    playback: true, advance: true,
    notes: "SI and degrees. Physical inputs restart the flight. speed scales playback. Advance uses simulation seconds and stops at impact. Optional spherical quadratic drag. Touchdown velocity precedes impact. Reset restores defaults.",
  },
  "physics.mechanics.spring-mass": {
    probe: { k: 30 },
    keys: ["k", "mass", "displacement", "velocity", "damping"],
    playback: true, advance: true,
    properties: { showTrails: flag, showVectors: flag, showInfo: flag },
    notes: "Mass kg, k N/m, displacement m, velocity m/s, damping N s/m. Displacement and velocity are current state; editing them also updates reset values.",
  },
};

for (const spec of Object.values(mechanics)) {
  spec.keys.push(...Object.keys(spec.properties ?? {}));
}
