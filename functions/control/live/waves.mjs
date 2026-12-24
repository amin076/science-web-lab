const optics = {
  probe: { objDistance: 300 },
  keys: ["lensType", "objDistance", "focalLength", "objHeight", "objType", "objSide"],
  playback: false,
  notes: "Steady-state thin element. Distances and heights use the same display unit. Near focus, image distance, magnification and height are null."
};
const range = (minimum, maximum) => ({ type: "number", minimum, maximum });
const source = {
  sourceCount: { type: "integer", minimum: 1, maximum: 24 },
  sourceIndex: { type: "integer", minimum: 1, maximum: 24 },
  x: range(0.04, 0.96), y: range(0.04, 0.96),
  frequency: range(0.5, 4), amplitude: range(0.1, 5), phase: range(-6.2832, 6.2832),
  active: { type: "boolean" }, motion: { type: "string",
    enum: ["static", "circle", "ellipse", "horizontal", "vertical", "figure-eight", "random-drift"] },
  motionSpeed: range(0.02, 0.8), motionRadius: range(0.02, 0.32), motionPhase: range(-100, 100),
  sourceSize: range(0.05, 1.5), pulseEnabled: { type: "boolean" },
  pulseOnTime: range(0.02, 1), pulseOffTime: range(0, 3)
};
export const waves = {
  "physics.optics.lens-mirror-2d": { ...optics },
  "physics.optics.lens-mirror-3d": { ...optics },
  "physics.optics.microscope": {
    keys: ["zoom", "light", "focus", "specimen"],
    properties: { specimen: { type: "string", enum: ["leaf", "onion", "yeast", "bacteria", "virus"] } },
    probe: { zoom: 4 }, playback: false,
    notes: "Illustrated samples. Read magnification and field width in micrometres."
  },
  "physics.optics.microscope-telescope": {
    keys: ["mode", "objectiveFocal", "eyepieceFocal", "separation", "objectDistance", "apertureRadius",
      "fieldAngle", "hudVisible", "showRays", "zoom", "panX", "panY"],
    probe: { eyepieceFocal: 25 }, playback: true, advance: true,
    notes: "Steady-state paraxial optics. Inputs in mm and degrees, output distances in m except focusTargetMm. Only ray markers animate."
  },
  "physics.waves.surface-waves-double-slit": {
    keys: ["sourceMode", "amplitude", "frequency", "waveSpeed", "damping", "barrierEnabled",
      "barrierX01", "barrierThickness", "slitGap", "slitWidth"],
    properties: {
      pulseX: { type: "integer", minimum: 2, maximum: 397 },
      pulseY: { type: "integer", minimum: 2, maximum: 237 },
    },
    validate: (p, prior) => {
      const gap = p.slitGap ?? prior.slitGap;
      const width = p.slitWidth ?? prior.slitWidth;
      return (p.pulseX === undefined) === (p.pulseY === undefined)
        && (p.pulseX === undefined || (p.sourceMode ?? prior.sourceMode ?? "click") === "click")
        && (gap === undefined || width === undefined || width <= Math.min(gap - 1, 117 - gap));
    },
    probe: { frequency: 2 }, playback: true, advance: true,
    notes: "1/60 s grid steps with remainder carried forward. Reset clears waves. In click mode send pulseX and pulseY together to inject one pulse (cell indices). Slit offset and half width in cells. Width <= min(gap-1,117-gap)."
  },
  "physics.waves.multi-source-interference": {
    keys: ["renderMode", "waveSpeed", "damping", "preset", "causticStyle", "bloom", "depth", "contrast",
      "caustics", "colorShift", "orbGlow", "highlightSoftness", "surfaceDetail", "lightAngle", "backgroundGlow",
      "durationSeconds", "fps", ...Object.keys(source)],
    properties: { ...source, fps: { type: "number", enum: [30, 60], minimum: 30, maximum: 60 } },
    validate: (p, prior) => !p.sourceIndex || p.sourceIndex <= (p.sourceCount ?? prior.sourceCount ?? 24),
    probe: { waveSpeed: 18 }, playback: true, advance: true,
    notes: "1/60 s grid solver. Set sourceCount before selecting sourceIndex (1-based). Positions normalized, phase in radians. Reset clears waves. Video settings do not start capture."
  },
  "physics.acoustics.doppler": {
    keys: ["motion", "emittedFrequencyHz", "sourceSpeedMps", "sourcePositionM", "observerPositionM", "observerVelocityMps"],
    validate: p => !(p.motion === "stationary" && p.sourceSpeedMps > 0)
      && !(p.motion && p.motion !== "stationary" && p.sourcePositionM !== undefined
        && p.sourcePositionM === p.observerPositionM),
    probe: { emittedFrequencyHz: 520 }, playback: true, advance: true,
    notes: "Single scientific source, SI. Motion is relative to observer position. For nonzero source speed choose approaching or receding. Remote play is silent. Reset clears sources."
  },
  "physics.acoustics.sound-waves": {
    keys: ["mode", "freq1", "freq2", "waveType", "volume"],
    properties: { mode: { type: "string", enum: ["generator", "beats"] } },
    probe: { freq1: 530 }, playback: true, advance: true,
    notes: "Silent ideal-wave visual preview in seconds. Beat frequency is the difference of the two input frequencies. Audio and microphone activation require user interaction."
  },
  "physics.acoustics.spatial-audio": {
    keys: ["x", "z", "volume"], probe: { x: 4 }, playback: true,
    notes: "Silent speaker visualization. Read source distance in metres and ideal inverse-distance gain. Audio activation requires user interaction."
  }
};
