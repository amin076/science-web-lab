// Only native settings that the live page can actually apply and read back.
const target = (...names) => ({ type: "string", enum: names });
const toggle = { type: "boolean" };
export const space = {
  "astronomy.kepler-lab": {
    keys: ["launchDistance", "launchVelocity", "launchAngle", "showSweeps", "hudVisible"],
    properties: { hudVisible: toggle },
    playback: true, advance: true, probe: { launchDistance: 300 },
    notes: "Changing launch conditions restarts the Kepler engine. Read radius r, speed v, sector area, orbit elements and time in scaled model units. Reset after a crash.",
  },
  "astronomy.space.earth-orbit-lab": {
    autoFollow: true,
    keys: ["simMode", "timeScale", "showTrails", "showVectors", "showLOS", "showOrbits",
      "showOnlyVisible", "showMoon", "showLagrangePoints", "showLabels", "telescopeLat",
      "telescopeLon", "earthRotationOn", "focusTarget"],
    properties: {
      earthRotationOn: toggle,
      focusTarget: target("earth", "moon", "ISS", "CSS", "HST", "JWST", "Gateway", "GPS"),
    },
    validate: patch => !(patch.focusTarget === "moon" && patch.showMoon === false),
    playback: true, advance: true, probe: { telescopeLat: 12 },
    notes: "Time in seconds, angles in degrees. Positions (m) and velocities (m/s) relative to parent, up to 16 bodies. focusTarget selects or loads a mission. JWST is a fixed reference. Reset creates a fresh ISS orbit with random phase.",
  },
  "astronomy.space.satellites-telescopes": {
    keys: ["timeScale", "dt", "showTrails", "showOrbits", "showVectors", "showLOS",
      "showStars", "mode", "zoom", "focusTarget"],
    properties: {
      zoom: { type: "number", minimum: 0.000001, maximum: 20 },
      focusTarget: target("SUN", "EARTH", "MOON", "ISS", "TIANGONG", "HUBBLE", "JWST",
        "STARLINK", "LRO", "CAPSTONE", "GATEWAY", "LEO", "MEO", "GEO"),
    },
    playback: true, advance: true, probe: { timeScale: 125 },
    notes: "Seconds, Earth-centered km, velocity in km/s relative to the listed center. Up to 16 bodies. Moon paths are illustrative. focusTarget selects or loads a mission. Changing mode frames the Sun unless a target is set. Set zoom after selection.",
  },
  "earth-science.geology.plate-tectonics": {
    keys: ["showCrust", "showMantle", "showOuter", "showInner", "showClouds", "showTectonics",
      "showAxis", "showField", "showNight", "sliceDepth", "sliceVariant", "scaleMode"],
    playback: false, probe: { sliceDepth: 3 },
    notes: "Static Earth cross-section. Set layer visibility, depth index (0–4), cutaway size and scale. No geodynamic time integration.",
  },
  "evolution-of-life": {
    keys: ["subjectId", "stageIndex"], playback: true, probe: { stageIndex: 1 },
    notes: "Read totalStages for each subject. Index starts at zero. Stages have individual geological dates, autoplay advances every 2.6 seconds. Reset rewinds the chosen timeline.",
  },
  "physics.challenges.moon-lander": {
    autoFollow: true,
    keys: ["mainThrust", "rotateLeft", "rotateRight"], playback: true, advance: true, probe: { mainThrust: true },
    notes: "Control inputs stay active until set false or reset. Play to fly. Read lander state, mission clock, landing pad and thresholds. Reset after landing or crash.",
  },
  "physics.fluid-mechanics.archimedes-principle": {
    keys: ["objDensity", "fluidDensity", "shape", "showForces", "showMath"],
    properties: { showMath: toggle },
    playback: true, advance: true, probe: { objDensity: 750 },
    notes: "Densities kg/m³, forces N, volumes m³, position m, velocity m/s. Shape and density changes restart the drop. Read the HUD after rendering. Heights approximate non-prismatic shapes.",
  },
  "physics.thermodynamics.gas": {
    keys: ["lockedParam", "volume", "temperature", "pressure"],
    validate: patch => {
      const fields = Object.keys(patch).filter(key => key !== "lockedParam");
      return fields.length <= 1 && (!fields.length || fields[0][0].toUpperCase() !== patch.lockedParam);
    },
    playback: false, probe: { volume: 15 },
    notes: "Equilibrium ideal gas at 1 mol. Set the lock T, V or P and at most one other quantity within bounds. Read T (K), V (L), P (atm). Impossible or locked changes are rejected by the lab.",
  },
  "creative.patterns.ambient-pattern-studio": {
    keys: ["pattern", "palette", "speed", "loopSeconds", "symmetry", "complexity", "intensity",
      "bloom", "depth", "drift", "rotation", "backgroundGlow", "particles", "recordingSeconds", "recordingFps"],
    properties: {
      recordingFps: { type: "integer", enum: [30, 60], minimum: 30, maximum: 60 },
      particles: { type: "integer", minimum: 0, maximum: 260 },
      symmetry: { type: "integer", minimum: 3, maximum: 24 },
    },
    playback: true, advance: true, probe: { speed: 3 },
    notes: "Visual animation clock in seconds. Reset rewinds, preserving settings. Recording preferences do not initiate capture or download.",
  },
};
