import {COUPLED_SCHEMA} from "../../esbiko-physics/waves/coupledPendulumCordModel.js";
import { instrumentParameters } from '../../simulations/subjects/physics/optics/microscope-telescope/instrumentModel.js';
import { projectileParameters } from '../../simulations/subjects/physics/mechanics/simple-projectile/simpleProjectileModel.js';
import {COMPARISON_PARAMETER_SCHEMA} from "../../simulations/subjects/physics/mechanics/compound-pendulum/comparisonModel.js";
import {POLYGON_SCHEMA} from "../../esbiko-physics/math/regularPolygonModel.js";
import {FRACTAL_SCHEMA} from "../../esbiko-physics/math/fractalModel.js";
export const simulationAgentManifest = Object.freeze({
 "math.geometry.fractals-2d": Object.freeze({
  adapterVersion:"esbiko-fractal-html.v1",actions:["open","configure","readState","play","pause","reset","record","export"],
  tools:["open_science_simulation","get_simulation_control_schema","create_simulation_session","control_simulation_session","read_simulation_session","close_simulation_session"],
  video:true,exportable:true,parameterSchema:FRACTAL_SCHEMA,
  stateSchema:{type:"object",properties:{simulationId:{type:"string"},parameters:{type:"object"},metrics:{type:"object"},elapsedSeconds:{type:"number"},stepPhase:{type:"number"}}},
 }),
 "math.geometry.regular-polygons-circle": Object.freeze({
  adapterVersion:"esbiko-regular-polygons.v1",actions:["open","configure","readState","play","pause","reset","record","export"],
  tools:["open_science_simulation","get_simulation_control_schema","create_simulation_session","control_simulation_session","read_simulation_session","close_simulation_session"],
  video:true,exportable:true,parameterSchema:POLYGON_SCHEMA,
  stateSchema:{type:"object",properties:{parameters:{type:"object"},geometry:{type:"object"},timeSeconds:{type:"number"}}},
 }),
  "physics.waves.coupled-pendulums-cord": Object.freeze({
    adapterVersion:"coupled-pendulums-cord.v1",
    actions:["open","configure","readState","play","pause","reset","record","export"],
    tools:["open_science_simulation","get_simulation_control_schema","create_simulation_session",
      "control_simulation_session","read_simulation_session","close_simulation_session"],
    video:true,exportable:true,
    parameterSchema:COUPLED_SCHEMA,
    stateSchema:{type:"object",properties:{
      simulationId:{type:"string"},timeSeconds:{type:"number"},
      pendulums:{type:"array"},knots:{type:"array"},energy:{type:"object"}
    }},
  }),

  "physics.waves.string-wave-lab": Object.freeze({
    adapterVersion:"string-wave-lab.browser-v3-video",
    actions:["open","configure","readState","play","pause","reset","record","export"],
    tools:["open_science_simulation"],
    video:true,exportable:true,
    parameterSchema:{"type":"object","properties":{"visibleCount":{"type":"integer","minimum":1,"maximum":4},"timeScale":{"type":"number","enum":[0.25,0.5,1,2]},"s1_mode":{"type":"string","enum":["continuous","pulse","dual"]},"s1_leftEnd":{"type":"string","enum":["fixed","free","absorbing"]},"s1_rightEnd":{"type":"string","enum":["fixed","free","absorbing"]},"s1_amp":{"type":"number","minimum":0.1,"maximum":1.2},"s1_rightAmp":{"type":"number","minimum":0.1,"maximum":1.2},"s1_freq":{"type":"number","minimum":0.25,"maximum":5},"s1_period":{"type":"number","minimum":0.2,"maximum":4},"s1_speed":{"type":"number","minimum":1,"maximum":40},"s1_mu":{"type":"number","minimum":0.05,"maximum":2},"s1_tension":{"type":"number","minimum":0.2,"maximum":300},"s1_mass":{"type":"number","minimum":0.6,"maximum":24},"s1_shape":{"type":"string","enum":["sine","gaussian","triangle","square","ricker","chirp","composite","asymmetric"]},"s1_rightShape":{"type":"string","enum":["sine","gaussian","triangle","square","ricker","chirp","composite","asymmetric"]},"s1_cycles":{"type":"number","enum":[0.5,0.75,1,1.5,2,3]},"s1_polarity":{"type":"integer","enum":[-1,1]},"s1_auto":{"type":"boolean"},"s2_mode":{"type":"string","enum":["continuous","pulse","dual"]},"s2_leftEnd":{"type":"string","enum":["fixed","free","absorbing"]},"s2_rightEnd":{"type":"string","enum":["fixed","free","absorbing"]},"s2_amp":{"type":"number","minimum":0.1,"maximum":1.2},"s2_rightAmp":{"type":"number","minimum":0.1,"maximum":1.2},"s2_freq":{"type":"number","minimum":0.25,"maximum":5},"s2_period":{"type":"number","minimum":0.2,"maximum":4},"s2_speed":{"type":"number","minimum":1,"maximum":40},"s2_mu":{"type":"number","minimum":0.05,"maximum":2},"s2_tension":{"type":"number","minimum":0.2,"maximum":300},"s2_mass":{"type":"number","minimum":0.6,"maximum":24},"s2_shape":{"type":"string","enum":["sine","gaussian","triangle","square","ricker","chirp","composite","asymmetric"]},"s2_rightShape":{"type":"string","enum":["sine","gaussian","triangle","square","ricker","chirp","composite","asymmetric"]},"s2_cycles":{"type":"number","enum":[0.5,0.75,1,1.5,2,3]},"s2_polarity":{"type":"integer","enum":[-1,1]},"s2_auto":{"type":"boolean"},"s3_mode":{"type":"string","enum":["continuous","pulse","dual"]},"s3_leftEnd":{"type":"string","enum":["fixed","free","absorbing"]},"s3_rightEnd":{"type":"string","enum":["fixed","free","absorbing"]},"s3_amp":{"type":"number","minimum":0.1,"maximum":1.2},"s3_rightAmp":{"type":"number","minimum":0.1,"maximum":1.2},"s3_freq":{"type":"number","minimum":0.25,"maximum":5},"s3_period":{"type":"number","minimum":0.2,"maximum":4},"s3_speed":{"type":"number","minimum":1,"maximum":40},"s3_mu":{"type":"number","minimum":0.05,"maximum":2},"s3_tension":{"type":"number","minimum":0.2,"maximum":300},"s3_mass":{"type":"number","minimum":0.6,"maximum":24},"s3_shape":{"type":"string","enum":["sine","gaussian","triangle","square","ricker","chirp","composite","asymmetric"]},"s3_rightShape":{"type":"string","enum":["sine","gaussian","triangle","square","ricker","chirp","composite","asymmetric"]},"s3_cycles":{"type":"number","enum":[0.5,0.75,1,1.5,2,3]},"s3_polarity":{"type":"integer","enum":[-1,1]},"s3_auto":{"type":"boolean"},"s4_mode":{"type":"string","enum":["continuous","pulse","dual"]},"s4_leftEnd":{"type":"string","enum":["fixed","free","absorbing"]},"s4_rightEnd":{"type":"string","enum":["fixed","free","absorbing"]},"s4_amp":{"type":"number","minimum":0.1,"maximum":1.2},"s4_rightAmp":{"type":"number","minimum":0.1,"maximum":1.2},"s4_freq":{"type":"number","minimum":0.25,"maximum":5},"s4_period":{"type":"number","minimum":0.2,"maximum":4},"s4_speed":{"type":"number","minimum":1,"maximum":40},"s4_mu":{"type":"number","minimum":0.05,"maximum":2},"s4_tension":{"type":"number","minimum":0.2,"maximum":300},"s4_mass":{"type":"number","minimum":0.6,"maximum":24},"s4_shape":{"type":"string","enum":["sine","gaussian","triangle","square","ricker","chirp","composite","asymmetric"]},"s4_rightShape":{"type":"string","enum":["sine","gaussian","triangle","square","ricker","chirp","composite","asymmetric"]},"s4_cycles":{"type":"number","enum":[0.5,0.75,1,1.5,2,3]},"s4_polarity":{"type":"integer","enum":[-1,1]},"s4_auto":{"type":"boolean"}},"additionalProperties":false},
    stateSchema:{type:"object",properties:{
      simulationId:{type:"string"},visibleCount:{type:"integer"},elapsedSeconds:{type:"number"},
      running:{type:"boolean"},timeScale:{type:"number"},strings:{type:"array"}
    }},
  }),

  "physics.mechanics.compound-pendulum": Object.freeze({
    adapterVersion: "compound-pendulum-comparison.v1",
    actions: ["open","configure","readState","play","pause","reset","record","export"],
    tools: ["open_science_simulation"],
    video: true, exportable: true,
    parameterSchema: COMPARISON_PARAMETER_SCHEMA,
    stateSchema: {type:"object",properties:{
      running:{type:"boolean"}, elapsedSeconds:{type:"number"},
      parameters:{type:"object"},physics:{type:"object"},
      camera:{type:"object"},recording:{type:"object"},
    }},
  }),
  "physics.optics.microscope-telescope": Object.freeze({
    adapterVersion: 'optical-instruments.v1', actions: ['open','configure','readState','play','pause','reset','record','export'],
    tools: ['open_science_simulation'], video: true, exportable: true,
    parameterSchema: { type: 'object', properties: instrumentParameters, additionalProperties: false },
    stateSchema: { type: 'object', properties: { parameters: { type: 'object' }, optics: { type: 'object' }, running: { type: 'boolean' }, animationTime: { type: 'number' } } },
  }),
  "physics.mechanics.simple-projectile": Object.freeze({adapterVersion:'simple-projectile.v1',actions:['open','configure','readState','play','pause','reset','record','export'],tools:['open_science_simulation'],video:true,exportable:true,parameterSchema:{type:'object',properties:projectileParameters,additionalProperties:false},stateSchema:{type:'object',properties:{running:{type:'boolean'},time:{type:'number'},x:{type:'number'},y:{type:'number'},vx:{type:'number'},vy:{type:'number'},parameters:{type:'object'}}}}),
  "evolution-of-life": Object.freeze({adapterVersion:"evolution-timeline.v1",actions:["open","configure","readState","play","pause","reset"],tools:["open_science_simulation"],video:false,exportable:false,parameterSchema:{type:"object",properties:{"subjectId":{"type":"string","enum":["life","humans","cats","horses"]},"stageIndex":{"type":"integer","minimum":0,"maximum":200}},additionalProperties:false},stateSchema:{type:"object",properties:{simulationId:{type:"string"},state:{type:"object"}}}}),
  "physics.challenges.moon-lander": Object.freeze({adapterVersion:"moon-lander.v1",actions:["open","configure","readState","play","pause","reset"],tools:["open_science_simulation"],video:false,exportable:false,parameterSchema:{type:"object",properties:{"mainThrust":{"type":"boolean"},"rotateLeft":{"type":"boolean"},"rotateRight":{"type":"boolean"}},additionalProperties:false},stateSchema:{type:"object",properties:{simulationId:{type:"string"},state:{type:"object"}}}}),
  "physics.optics.lens-mirror-3d": Object.freeze({adapterVersion:"optics3d.v1",actions:["open","configure","readState","reset"],tools:["open_science_simulation"],video:false,exportable:false,parameterSchema:{type:"object",properties:{"lensType":{"type":"string","enum":["convex-lens","concave-lens","concave-mirror","convex-mirror"]},"objDistance":{"type":"number","minimum":50,"maximum":450},"focalLength":{"type":"number","minimum":50,"maximum":300},"objHeight":{"type":"number","minimum":20,"maximum":63},"objType":{"type":"string","enum":["tree","arrow"]},"objSide":{"type":"string","enum":["left","right"]}},additionalProperties:false},stateSchema:{type:"object",properties:{simulationId:{type:"string"},state:{type:"object"}}}}),
  "earth-science.geology.plate-tectonics": Object.freeze({adapterVersion:"geology3d.v1",actions:["open","configure","readState","reset"],tools:["open_science_simulation"],video:false,exportable:false,parameterSchema:{type:"object",properties:{"showCrust":{"type":"boolean"},"showMantle":{"type":"boolean"},"showOuter":{"type":"boolean"},"showInner":{"type":"boolean"},"showClouds":{"type":"boolean"},"showTectonics":{"type":"boolean"},"showAxis":{"type":"boolean"},"showField":{"type":"boolean"},"showNight":{"type":"boolean"},"sliceDepth":{"type":"integer","minimum":0,"maximum":4},"sliceVariant":{"type":"string","enum":["small","big"]},"scaleMode":{"type":"string","enum":["scientific","schematic"]}},additionalProperties:false},stateSchema:{type:"object",properties:{simulationId:{type:"string"},state:{type:"object"}}}}),
  "astronomy.space.satellites-telescopes": Object.freeze({adapterVersion:"satellites.v1",actions:["open","configure","readState","play","pause","reset"],tools:["open_science_simulation"],video:false,exportable:false,parameterSchema:{type:"object",properties:{"timeScale":{"type":"number","minimum":0,"maximum":2000},"dt":{"type":"number","minimum":0.1,"maximum":60},"showTrails":{"type":"boolean"},"showOrbits":{"type":"boolean"},"showVectors":{"type":"boolean"},"showLOS":{"type":"boolean"},"showStars":{"type":"boolean"},"mode":{"type":"string","enum":["EDUCATIONAL","REALISTIC"]},"zoom":{"type":"number","minimum":0.0005,"maximum":20}},additionalProperties:false},stateSchema:{type:"object",properties:{simulationId:{type:"string"},state:{type:"object"}}}}),

  "physics.optics.lens-mirror-2d": Object.freeze({
    adapterVersion: "optics-2d.v1",
    actions: ["open","configure","readState","reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: { type: "object", properties: {"lensType":{"type":"string","enum":["convex-lens","concave-lens","concave-mirror","convex-mirror"]},"objDistance":{"type":"number","minimum":50,"maximum":450},"focalLength":{"type":"number","minimum":50,"maximum":300},"objHeight":{"type":"number","minimum":20,"maximum":63},"objType":{"type":"string","enum":["tree","arrow"]},"objSide":{"type":"string","enum":["left","right"]}}, additionalProperties: false },
    stateSchema: { type:"object", properties: {"lensType":{"type":"string"},"objDistance":{"type":"number"},"focalLength":{"type":"number"},"objHeight":{"type":"number"},"objType":{"type":"string"},"objSide":{"type":"string"}} },
  }),
  "physics.electricity.circuits": Object.freeze({
    adapterVersion: "electric-circuits.v1",
    actions: ["open","configure","readState","play","pause","reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: { type: "object", properties: {"componentType":{"type":"string","enum":["battery","ac_source","resistor","capacitor","inductor","switch","diode","led","ground","node"]},"x":{"type":"number","minimum":0,"maximum":3000},"y":{"type":"number","minimum":0,"maximum":3000}}, additionalProperties: false },
    stateSchema: { type:"object", properties: {"isSimulating":{"type":"boolean"},"components":{"type":"array"},"connections":{"type":"array"},"selectedId":{"type":["string","null"]},"results":{"type":"object"}} },
  }),
  "creative.patterns.ambient-pattern-studio": Object.freeze({
    adapterVersion: "ambient-pattern.v1",
    actions: ["open","configure","readState","play","pause","reset","record"],
    tools: ["open_science_simulation"],
    video: true,
    exportable: true,
    parameterSchema: { type: "object", properties: {"pattern":{"type":"string","enum":["kaleidoscope","tunnel","neon-contours","laser-trails","prism-ribbons","neon-vortex","mandala","aurora","particles","solar-system","flow-field","lissajous","metaballs"]},"palette":{"type":"string","enum":["aurora","ember","ocean","violet","cyberpop","laserwave","prism","cosmic","mono"]},"speed":{"type":"number","minimum":1,"maximum":6},"loopSeconds":{"type":"number","minimum":15,"maximum":180},"symmetry":{"type":"number","minimum":3,"maximum":24},"complexity":{"type":"number","minimum":0,"maximum":1},"intensity":{"type":"number","minimum":0.1,"maximum":2},"bloom":{"type":"number","minimum":0,"maximum":3},"depth":{"type":"number","minimum":0,"maximum":2},"drift":{"type":"number","minimum":0,"maximum":1.5},"rotation":{"type":"number","minimum":-2,"maximum":2},"backgroundGlow":{"type":"number","minimum":0,"maximum":2},"particles":{"type":"number","minimum":0,"maximum":260},"recordingSeconds":{"type":"number","minimum":15,"maximum":600},"recordingFps":{"type":"number","minimum":30,"maximum":60}}, additionalProperties: false },
    stateSchema: { type:"object", properties: {"isPlaying":{"type":"boolean"},"isRecording":{"type":"boolean"},"settings":{"type":"object"},"elapsedSeconds":{"type":"number"},"captureGuide":{"type":"string"}} },
  }),

  "physics.thermodynamics.gas": Object.freeze({
    adapterVersion: "ideal-gas.v1",
    actions: ["open","configure","readState","reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: { type: "object", properties: {
  "lockedParam": {
    "type": "string",
    "enum": [
      "T",
      "P",
      "V"
    ]
  },
  "volume": {
    "type": "number",
    "minimum": 5,
    "maximum": 85
  },
  "temperature": {
    "type": "number",
    "minimum": 100,
    "maximum": 1000
  },
  "pressure": {
    "type": "number",
    "minimum": 1,
    "maximum": 20
  }
}, additionalProperties: false },
    stateSchema: { type: "object", properties: {"volume":{"type":"number"},"temperature":{"type":"number"},"pressure":{"type":"number"},"lockedParam":{"type":"string"},"warning":{"type":"string"}} },
  }),
  "physics.acoustics.spatial-audio": Object.freeze({
    adapterVersion: "spatial-audio.v1",
    actions: ["open","configure","readState","play","pause","reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: { type: "object", properties: {
  "volume": {
    "type": "number",
    "minimum": 0,
    "maximum": 1
  },
  "x": {
    "type": "number",
    "minimum": -10,
    "maximum": 10
  },
  "z": {
    "type": "number",
    "minimum": -8,
    "maximum": 8
  }
}, additionalProperties: false },
    stateSchema: { type: "object", properties: {"volume":{"type":"number"},"x":{"type":"number"},"z":{"type":"number"},"playing":{"type":"boolean"},"audioContextState":{"type":"string"}} },
  }),

  "physics.waves.surface-waves-double-slit": Object.freeze({
    adapterVersion: "ripple-tank-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: {
      type: "object",
      properties: {
        sourceMode: { type: "string", enum: ["continuous", "click"] },
        amplitude: { type: "number", minimum: 0.1, maximum: 3 },
        frequency: { type: "number", minimum: 0.2, maximum: 5 },
        waveSpeed: { type: "number", minimum: 1, maximum: 20 },
        damping: { type: "number", minimum: 0, maximum: 0.1 },
        barrierEnabled: { type: "boolean" },
        barrierX01: { type: "number", minimum: 0.1, maximum: 0.9 },
        barrierThickness: { type: "integer", minimum: 1, maximum: 10 },
        slitGap: { type: "integer", minimum: 10, maximum: 100, description: "Centre offset in cells. Centre spacing is twice this value." },
        slitWidth: { type: "integer", minimum: 2, maximum: 40, description: "Half-width in cells. Full width is 2*slitWidth+1. Must not exceed min(slitGap-1,117-slitGap)." },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["running", "sourceMode", "amplitude", "frequency", "waveSpeed", "damping", "barrierEnabled", "barrierX01", "barrierThickness", "slitGap", "slitWidth"],
      properties: {
        running: { type: "boolean" },
        sourceMode: { type: "string" },
        amplitude: { type: "number" },
        frequency: { type: "number" },
        waveSpeed: { type: "number" },
        damping: { type: "number" },
        barrierEnabled: { type: "boolean" },
        barrierX01: { type: "number" },
        barrierThickness: { type: "number" },
        slitGap: { type: "number" },
        slitWidth: { type: "number" },
        widthCells: { type: "integer" },
        separationCells: { type: "integer" },
        adjusted: { type: "boolean" },
      },
    },
  }),

  "astronomy.kepler-lab": Object.freeze({
    adapterVersion: "kepler-lab-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: {
      type: "object",
      properties: {
        launchDistance: { type: "number", minimum: 100, maximum: 1000 },
        launchVelocity: { type: "number", minimum: 10, maximum: 120 },
        launchAngle: { type: "number", minimum: -180, maximum: 180 },
        showSweeps: { type: "boolean" },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["simulationId", "running", "params", "telemetry", "status"],
      properties: {
        simulationId: { const: "astronomy.kepler-lab" },
        running: { type: "boolean" },
        params: { type: "object" },
        telemetry: { type: "object" },
        status: { type: "string" },
      },
    },
  }),

  "physics.electricity.coulomb-law-3d": Object.freeze({
    adapterVersion: "coulomb-law-3d-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: {
      type: "object",
      properties: {
        q1: { type: "number", minimum: -10, maximum: 10 },
        q2: { type: "number", minimum: -10, maximum: 10 },
        x1: { type: "number", minimum: -8, maximum: 8 },
        y1: { type: "number", minimum: -5, maximum: 5 },
        z1: { type: "number", minimum: -8, maximum: 8 },
        x2: { type: "number", minimum: -8, maximum: 8 },
        y2: { type: "number", minimum: -5, maximum: 5 },
        z2: { type: "number", minimum: -8, maximum: 8 },
        showField: { type: "boolean" },
        showFlux: { type: "boolean" },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["running", "q1", "q2", "pos1", "pos2", "k", "showField", "showFlux", "distance", "force"],
      properties: {
        running: { type: "boolean" },
        q1: { type: "number" },
        q2: { type: "number" },
        pos1: { type: "object" },
        pos2: { type: "object" },
        k: { type: "number" },
        showField: { type: "boolean" },
        showFlux: { type: "boolean" },
        distance: { type: "number" },
        force: { type: "object" },
      },
    },
  }),

  "physics.optics.microscope": Object.freeze({
    adapterVersion: "microscope-adapter.v1",
    actions: ["open", "configure", "readState", "reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: {
      type: "object",
      properties: {
        focus: { type: "number", minimum: 0, maximum: 1 },
        zoom: { type: "number", minimum: 1, maximum: 10 },
        light: { type: "number", minimum: 0.2, maximum: 2 },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["simulationId", "focus", "zoom", "light"],
      properties: {
        simulationId: { const: "physics.optics.microscope" },
        focus: { type: "number" },
        zoom: { type: "number" },
        light: { type: "number" },
      },
    },
  }),


  "physics.acoustics.doppler": Object.freeze({
    adapterVersion: "doppler-adapter.v1",
    actions: [
      "open",
      "configure",
      "readState",
      "play",
      "pause",
      "reset",
      "record",
      "export",
    ],
    tools: ["run_doppler_experiment", "open_science_simulation"],
    video: true,
    exportable: true,
    parameterSchema: {
      type: "object",
      properties: {
        motion: {
          type: "string",
          enum: ["approaching", "receding", "stationary"],
        },
        emittedFrequencyHz: { type: "number", minimum: 100, maximum: 1000 },
        sourceSpeedMps: { type: "number", minimum: 0, maximum: 150 },
        sourcePositionM: { type: "number", minimum: 0, maximum: 1000 },
        observerPositionM: { type: "number", minimum: 0, maximum: 1000 },
        observerVelocityMps: { type: "number", minimum: -100, maximum: 100 },
      },
      required: ["motion"],
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["simulationId", "status", "observer", "sources"],
      properties: {
        simulationId: { const: "physics.acoustics.doppler" },
        status: { type: "string", enum: ["running", "paused"] },
        observer: { type: "object" },
        sources: { type: "array" },
      },
    },
  }),

  "physics.mechanics.simple-pendulum": Object.freeze({
    adapterVersion: "pendulum-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset", "record", "export"],
    tools: ["open_science_simulation"],
    video: true,
    exportable: true,
    parameterSchema: {
      type: "object",
      properties: {
        lengthM: { type: "number", minimum: 0.5, maximum: 3.0 },
        massKg: { type: "number", minimum: 0.1, maximum: 10.0 },
        entryAngle: { type: "number", minimum: -170, maximum: 170 },
        elasticity: { type: "number", minimum: 0.98, maximum: 1.0 },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["running", "lengthM", "massKg", "entryAngle", "elasticity"],
      properties: {
        running: { type: "boolean" },
        lengthM: { type: "number" },
        massKg: { type: "number" },
        entryAngle: { type: "number" },
        thetaRadians: { type: "number" },
        angularVelocity: { type: "number" },
        angularAccelerationRadps2: { type: "number" },
        elapsedSeconds: { type: "number" },
        elasticity: { type: "number" },
      },
    },
  }),

  "physics.mechanics.spring-mass": Object.freeze({
    adapterVersion: "spring-mass-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset", "record", "export"],
    tools: ["open_science_simulation"],
    video: true,
    exportable: true,
    parameterSchema: {
      type: "object",
      properties: {
        k: { type: "number", minimum: 1, maximum: 100 },
        mass: { type: "number", minimum: 0.1, maximum: 10 },
        displacement: { type: "number", minimum: -5, maximum: 5 },
        velocity: { type: "number", minimum: -10, maximum: 10 },
        damping: { type: "number", minimum: 0, maximum: 2 },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["running", "k", "mass", "displacement", "velocity", "damping"],
      properties: {
        running: { type: "boolean" },
        k: { type: "number" },
        mass: { type: "number" },
        displacement: { type: "number" },
        velocity: { type: "number" },
        damping: { type: "number" },
      },
    },
  }),

  "physics.mechanics.circular-motion": Object.freeze({
    adapterVersion: "circular-motion-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: {
      type: "object",
      properties: {
        radius: { type: "number", minimum: 10, maximum: 200 },
        omega0: { type: "number", minimum: -5, maximum: 5 },
        alpha: { type: "number", minimum: -2, maximum: 2 },
        mass: { type: "number", minimum: 0.1, maximum: 10 },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["running", "radius", "omega0", "alpha", "mass"],
      properties: {
        running: { type: "boolean" },
        radius: { type: "number" },
        omega0: { type: "number" },
        alpha: { type: "number" },
        mass: { type: "number" },
      },
    },
  }),

  "physics.mechanics.projectile": Object.freeze({
    adapterVersion: "projectile-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: {
      type: "object",
      properties: {
        gravity: { type: "number", minimum: 0, maximum: 25 },
        airResistance: { type: "number", minimum: 0, maximum: 0.2 },
        selectedObject: {
          type: "string",
          enum: ["ball", "car", "plane", "parcel"],
        },
        x: { type: "number", minimum: -500, maximum: 500 },
        y: { type: "number", minimum: 0, maximum: 200 },
        vx: { type: "number", minimum: -50, maximum: 50 },
        vy: { type: "number", minimum: -50, maximum: 50 },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["running", "gravity", "airResistance", "selectedObject"],
      properties: {
        running: { type: "boolean" },
        gravity: { type: "number" },
        airResistance: { type: "number" },
        selectedObject: { type: "string" },
        objects: { type: "array" },
      },
    },
  }),

  "physics.mechanics.gravity-comparison": Object.freeze({
    adapterVersion: "gravity-comparison-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset"],
    tools: ["open_science_simulation"],
    video: true,
    exportable: false,
    parameterSchema: {
      type: "object",
      properties: {
        mode: {
          type: "string",
          enum: ["freeFall", "projectile"],
        },
        freeFallHeight: { type: "number", minimum: 20, maximum: 150 },
        projectileSpeed: { type: "number", minimum: 5, maximum: 100 },
        projectileAngleDeg: { type: "number", minimum: 5, maximum: 85 },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["running", "mode", "freeFallHeight", "projectileSpeed", "projectileAngleDeg"],
      properties: {
        running: { type: "boolean" },
        mode: { type: "string" },
        freeFallHeight: { type: "number" },
        projectileSpeed: { type: "number" },
        projectileAngleDeg: { type: "number" },
      },
    },
  }),

  "physics.mechanics.seesaw": Object.freeze({
    adapterVersion: "seesaw-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: {
      type: "object",
      properties: {
        fulcrumHeight: { type: "number", minimum: 0.5, maximum: 4 },
        leftArmLength: { type: "number", minimum: 1, maximum: 5 },
        rightArmLength: { type: "number", minimum: 1, maximum: 5 },
        plankMass: { type: "number", minimum: 5, maximum: 50 },
        damping: { type: "number", minimum: 0, maximum: 1 },
        friction: { type: "number", minimum: 0, maximum: 1 },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: [
        "running",
        "fulcrumHeight",
        "leftArmLength",
        "rightArmLength",
        "plankMass",
        "damping",
        "friction",
      ],
      properties: {
        running: { type: "boolean" },
        fulcrumHeight: { type: "number" },
        leftArmLength: { type: "number" },
        rightArmLength: { type: "number" },
        plankMass: { type: "number" },
        damping: { type: "number" },
        friction: { type: "number" },
      },
    },
  }),

  "physics.mechanics.collision": Object.freeze({
    adapterVersion: "collision-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: {
      type: "object",
      properties: {
        restitution: { type: "number", minimum: 0, maximum: 1 },
        timeScale: { type: "number", minimum: 0, maximum: 5 },
        p1Mass: { type: "number", minimum: 0.1, maximum: 1000 },
        p1Vx: { type: "number", minimum: -100, maximum: 100 },
        p1Vy: { type: "number", minimum: -100, maximum: 100 },
        p2Mass: { type: "number", minimum: 0.1, maximum: 1000 },
        p2Vx: { type: "number", minimum: -100, maximum: 100 },
        p2Vy: { type: "number", minimum: -100, maximum: 100 },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["running", "restitution", "timeScale", "p1", "p2"],
      properties: {
        running: { type: "boolean" },
        restitution: { type: "number" },
        timeScale: { type: "number" },
        p1: { type: "object" },
        p2: { type: "object" },
      },
    },
  }),

  "physics.mechanics.pulley-system": Object.freeze({
    adapterVersion: "pulley-system-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: {
      type: "object",
      properties: {
        config: {
          type: "string",
          enum: ["fixed", "movable", "bt_luff", "bt2", "bt_gyn", "bt3"],
        },
        loadMass: { type: "number", minimum: 1, maximum: 500 },
        effortForce: { type: "number", minimum: 0, maximum: 2000 },
        g: { type: "number", minimum: 0, maximum: 20 },
        efficiency: { type: "number", minimum: 0.5, maximum: 1 },
        damping: { type: "number", minimum: 0, maximum: 200 },
        showForces: { type: "boolean" },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["running", "config", "loadMass", "effortForce", "g", "efficiency", "damping"],
      properties: {
        running: { type: "boolean" },
        config: { type: "string" },
        loadMass: { type: "number" },
        effortForce: { type: "number" },
        g: { type: "number" },
        efficiency: { type: "number" },
        damping: { type: "number" },
        showForces: { type: "boolean" },
      },
    },
  }),

  "physics.mechanics.two-body-gravity": Object.freeze({
    adapterVersion: "two-body-gravity-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: {
      type: "object",
      properties: {
        m1: { type: "number", minimum: 1, maximum: 2000 },
        v1: { type: "number", minimum: 0, maximum: 100 },
        ang1: { type: "number", minimum: 0, maximum: 360 },
        x1: { type: "number", minimum: -50, maximum: 50 },
        m2: { type: "number", minimum: 0.1, maximum: 2000 },
        v2: { type: "number", minimum: 0, maximum: 100 },
        ang2: { type: "number", minimum: 0, maximum: 360 },
        x2: { type: "number", minimum: -50, maximum: 50 },
        G: { type: "number", minimum: 0.1, maximum: 50 },
        showVectors: { type: "boolean" },
        showTrail: { type: "boolean" },
        showCM: { type: "boolean" },
        followCM: { type: "boolean" },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["running", "m1", "m2", "G"],
      properties: {
        running: { type: "boolean" },
        m1: { type: "number" },
        m2: { type: "number" },
        G: { type: "number" },
      },
    },
  }),

  "physics.fluid-mechanics.archimedes-principle": Object.freeze({
    adapterVersion: "archimedes-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: {
      type: "object",
      properties: {
        objDensity: { type: "number", minimum: 50, maximum: 20000 },
        fluidDensity: { type: "number", minimum: 500, maximum: 14000 },
        shape: {
          type: "string",
          enum: ["box", "sphere", "cylinder", "cylinderHorizontal", "pyramid"],
        },
        showForces: { type: "boolean" },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["running", "objDensity", "fluidDensity", "shape"],
      properties: {
        running: { type: "boolean" },
        objDensity: { type: "number" },
        fluidDensity: { type: "number" },
        shape: { type: "string" },
        showForces: { type: "boolean" },
      },
    },
  }),

  "physics.acoustics.sound-waves": Object.freeze({
    adapterVersion: "sound-waves-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: {
      type: "object",
      properties: {
        mode: { type: "string", enum: ["generator", "beats", "mic"] },
        freq1: { type: "number", minimum: 100, maximum: 1000 },
        freq2: { type: "number", minimum: 100, maximum: 1000 },
        volume: { type: "number", minimum: 0, maximum: 1 },
        waveType: {
          type: "string",
          enum: ["sine", "square", "sawtooth", "triangle"],
        },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["running", "mode", "freq1", "freq2", "volume", "waveType"],
      properties: {
        running: { type: "boolean" },
        mode: { type: "string" },
        freq1: { type: "number" },
        freq2: { type: "number" },
        volume: { type: "number" },
        waveType: { type: "string" },
      },
    },
  }),

  "physics.electricity.coulomb-law-2d": Object.freeze({
    adapterVersion: "coulomb-law-2d-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: {
      type: "object",
      properties: {
        q1: { type: "number", minimum: -10, maximum: 10 },
        q2: { type: "number", minimum: -10, maximum: 10 },
        x1: { type: "number", minimum: -8, maximum: 8 },
        y1: { type: "number", minimum: -5, maximum: 5 },
        x2: { type: "number", minimum: -8, maximum: 8 },
        y2: { type: "number", minimum: -5, maximum: 5 },
        k: { type: "number", minimum: 0.1, maximum: 20 },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["running", "q1", "q2", "pos1", "pos2", "k"],
      properties: {
        running: { type: "boolean" },
        q1: { type: "number" },
        q2: { type: "number" },
        pos1: { type: "object" },
        pos2: { type: "object" },
        k: { type: "number" },
      },
    },
  }),

  "physics.mechanics.gyroscope": Object.freeze({
    adapterVersion: "gyroscope-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: {
      type: "object",
      properties: {
        spinSpeed: { type: "number", minimum: 0, maximum: 50 },
        tilt: { type: "number", minimum: 0, maximum: 85 },
        mass: { type: "number", minimum: 0.1, maximum: 5 },
        showVectors: { type: "boolean" },
        showTrail: { type: "boolean" },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: [
        "running",
        "spinSpeed",
        "tilt",
        "mass",
        "elapsedSeconds",
        "angularMomentum",
        "torque",
        "precession",
      ],
      properties: {
        running: { type: "boolean" },
        spinSpeed: { type: "number" },
        tilt: { type: "number" },
        mass: { type: "number" },
        elapsedSeconds: { type: "number" },
        angularMomentum: { type: "number" },
        torque: { type: "number" },
        precession: { type: "number" },
        showVectors: { type: "boolean" },
        showTrail: { type: "boolean" },
      },
    },
  }),

  "astronomy.space.solar-system": Object.freeze({
    adapterVersion: "solar-system-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset", "record", "export"],
    tools: ["open_science_simulation", "prepare_solar_system_video"],
    video: true,
    exportable: true,
    parameterSchema: {
      type: "object",
      properties: {
        speed: { type: "number", minimum: 0, maximum: 30 },
        scaleMode: {
          type: "string",
          enum: ["educational", "semiRealistic", "realistic"],
        },
        focusTarget: {
          type: "string",
          enum: ["system", "sun", "mercury", "venus", "earth", "moon", "mars", "jupiter", "saturn", "uranus", "neptune"],
        },
        showTrails: { type: "boolean" },
        showOrbits: { type: "boolean" },
        showAxis: { type: "boolean" },
        showStars: { type: "boolean" },
        showLabels: { type: "boolean" },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["running", "speed", "scaleMode", "focusTarget", "isTouring"],
      properties: {
        running: { type: "boolean" },
        speed: { type: "number" },
        scaleMode: { type: "string" },
        focusTarget: { type: "string" },
        showTrails: { type: "boolean" },
        showOrbits: { type: "boolean" },
        showAxis: { type: "boolean" },
        showStars: { type: "boolean" },
        showLabels: { type: "boolean" },
        isTouring: { type: "boolean" },
        video: { type: "object" },
      },
    },
  }),

  "astronomy.space.solar-system-v2": Object.freeze({
    adapterVersion: "solar-system-adapter.v2",
    actions: ["open", "configure", "readState", "play", "pause", "reset", "record", "export"],
    tools: ["open_science_simulation", "prepare_solar_system_video"],
    video: true,
    exportable: true,
    parameterSchema: {
      type: "object",
      properties: {
        epochDays: { type: "number", minimum: -36525, maximum: 36525 },
        speed: { type: "number", minimum: 0, maximum: 30 },
        scaleMode: {
          type: "string",
          enum: ["educational", "semiRealistic", "realistic"],
        },
        focusTarget: {
          type: "string",
          enum: ["system", "sun", "mercury", "venus", "earth", "moon", "mars", "jupiter", "saturn", "uranus", "neptune"],
        },
        showTrails: { type: "boolean" },
        showOrbits: { type: "boolean" },
        showAxis: { type: "boolean" },
        showStars: { type: "boolean" },
        showLabels: { type: "boolean" },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["running", "speed", "scaleMode", "focusTarget", "isTouring"],
      properties: {
        running: { type: "boolean" },
        epochDays: { type: "number", minimum: -36525, maximum: 36525 },
        speed: { type: "number" },
        scaleMode: { type: "string" },
        focusTarget: { type: "string" },
        showTrails: { type: "boolean" },
        showOrbits: { type: "boolean" },
        showAxis: { type: "boolean" },
        showStars: { type: "boolean" },
        showLabels: { type: "boolean" },
        isTouring: { type: "boolean" },
        video: { type: "object" },
      },
    },
  }),

  "physics.waves.multi-source-interference": Object.freeze({
    adapterVersion: "multi-source-interference-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset", "record", "export"],
    tools: ["open_science_simulation"],
    video: true,
    exportable: true,
    parameterSchema: {
      type: "object",
      properties: {
        renderMode: { type: "string", enum: ["pattern", "water"] },
        waveSpeed: { type: "number", minimum: 10, maximum: 30 },
        damping: { type: "number", minimum: 0, maximum: 0.1 },
        preset: { type: "string", enum: ["deep-cinema", "aurora", "violet-neon", "solar-gold", "moon-pool"] },
        causticStyle: { type: "string", enum: ["silk", "ribbons", "prism", "glow", "off"] },
        bloom: { type: "number", minimum: 0.2, maximum: 3 },
        depth: { type: "number", minimum: 0.2, maximum: 2.4 },
        contrast: { type: "number", minimum: 0.5, maximum: 2.6 },
        caustics: { type: "number", minimum: 0, maximum: 1.1 },
        colorShift: { type: "number", minimum: 0, maximum: 1 },
        orbGlow: { type: "number", minimum: 0.1, maximum: 3 },
        highlightSoftness: { type: "number", minimum: 0, maximum: 1 },
        surfaceDetail: { type: "number", minimum: 0, maximum: 1.4 },
        lightAngle: { type: "number", minimum: -1, maximum: 1 },
        backgroundGlow: { type: "number", minimum: 0, maximum: 1.4 },
        durationSeconds: { type: "number", minimum: 5, maximum: 600 },
        fps: { type: "number", minimum: 30, maximum: 60 },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["simulationId", "running", "renderMode", "medium", "sources", "waterStyle", "video"],
      properties: {
        simulationId: { const: "physics.waves.multi-source-interference" },
        running: { type: "boolean" },
        elapsedSeconds: { type: "number" },
        renderMode: { type: "string" },
        medium: { type: "object" },
        sources: { type: "array" },
        waterStyle: { type: "object" },
        video: { type: "object" },
      },
    },
  }),

  "astronomy.space.earth-orbit-lab": Object.freeze({
    adapterVersion: "earth-orbit-lab-adapter.v1",
    actions: ["open", "configure", "readState", "play", "pause", "reset"],
    tools: ["open_science_simulation"],
    video: false,
    exportable: false,
    parameterSchema: {
      type: "object",
      properties: {
        simMode: { type: "string", enum: ["educational", "semi", "realistic"] },
        timeScale: { type: "number", minimum: 1, maximum: 500000 },
        showTrails: { type: "boolean" },
        showVectors: { type: "boolean" },
        showLOS: { type: "boolean" },
        showOrbits: { type: "boolean" },
        showOnlyVisible: { type: "boolean" },
        showMoon: { type: "boolean" },
        showLagrangePoints: { type: "boolean" },
        showLabels: { type: "boolean" },
        telescopeLat: { type: "number", minimum: -90, maximum: 90 },
        telescopeLon: { type: "number", minimum: -180, maximum: 180 },
      },
      additionalProperties: false,
    },
    stateSchema: {
      type: "object",
      required: ["running", "simMode", "timeScale"],
      properties: {
        running: { type: "boolean" },
        simMode: { type: "string" },
        timeScale: { type: "number" },
        showTrails: { type: "boolean" },
        showVectors: { type: "boolean" },
        showLOS: { type: "boolean" },
        showOrbits: { type: "boolean" },
        showOnlyVisible: { type: "boolean" },
        showMoon: { type: "boolean" },
        showLagrangePoints: { type: "boolean" },
        showLabels: { type: "boolean" },
        telescopeLat: { type: "number" },
        telescopeLon: { type: "number" },
      },
    },
  }),
});

export function getSimulationAgentManifestEntry(id) {
  return simulationAgentManifest[id] || null;
}
