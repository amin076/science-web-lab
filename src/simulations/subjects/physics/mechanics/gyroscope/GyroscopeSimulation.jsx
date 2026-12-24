import { useLiveControls } from "@/platform/control/useLiveControls.js";
// src/simulations/subjects/physics/mechanics/gyroscope/GyroscopeSimulation.jsx

import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { PMREMGenerator } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { ChevronDown, ChevronUp } from "lucide-react";

import Controls from "./Controls";
import Charts from "./Charts";
import GyroModel from "./GyroModel";
import { sampleGyroscope, stepGyroscope } from "./physics.js";

import { DEFAULT_CHART_CONFIG, DEFAULT_PARAMS } from "./schema";
import { formatNumber, pushCapped } from "./constants";
import { readEmbeddedMcpParameters } from "@/platform/agent";

// Compute a local studio reflection map once per renderer. No remote HDR fetch.
function StudioLighting() {
  const { gl, scene } = useThree();
  useLayoutEffect(() => {
    const previous = scene.environment;
    const room = new RoomEnvironment();
    const generator = new PMREMGenerator(gl);
    const map = generator.fromScene(room, 0.04);
    room.dispose();
    generator.dispose();
    scene.environment = map.texture;
    return () => {
      if (scene.environment === map.texture) scene.environment = previous;
      map.dispose();
    };
  }, [gl, scene]);
  return null;
}

const pivot = [0, 0.74, 0];
function ModelCamera() {
  const controls = useRef(null);
  const { camera, size } = useThree();
  useLayoutEffect(() => {
    const orbit = controls.current;
    if (!orbit || !size.width || !size.height) return;
    // A 1.15 scene-unit sphere about the pivot encloses the stand, labels and
    // vectors through the full tilt range. Fit the limiting viewport axis.
    const halfVertical = camera.fov * Math.PI / 360;
    const halfAngle = Math.atan(Math.tan(halfVertical) * Math.min(1, size.width / size.height));
    const distance = 1.15 / Math.sin(halfAngle);
    orbit.maxDistance = Math.max(6, distance * 1.35);
    camera.position.sub(orbit.target).setLength(distance).add(orbit.target);
    orbit.update();
  }, [camera, size.width, size.height]);
  return <OrbitControls ref={controls} makeDefault target={pivot} minDistance={1.25} enablePan={false} />;
}

export default function GyroscopeSimulation() {
  const initialMcpRef = useRef(null);

  if (!initialMcpRef.current) {
    initialMcpRef.current = readEmbeddedMcpParameters(
      "physics.mechanics.gyroscope",
      DEFAULT_PARAMS,
    );
  }

  const initialMcp = initialMcpRef.current;
  const configuredInitialParams = {
    ...DEFAULT_PARAMS,
    ...initialMcp.values,
  };

  const [running, setRunning] = useState(false);
  const [params, setParams] = useState(configuredInitialParams);
  const [showAnalysis, setShowAnalysis] = useState(false);

  const [physicsState, setPhysicsState] = useState(() => sampleGyroscope(configuredInitialParams));
  const frameRef = useRef(physicsState);
  const [resetId, setResetId] = useState(0);
  const samplesRef = useRef([]);
  const [chartData, setChartData] = useState([]);

  const onReset = useCallback(() => {
    setRunning(false);
    const initial = sampleGyroscope(params);
    frameRef.current = initial;
    samplesRef.current = [];
    setPhysicsState(initial);
    setChartData([]);
    setResetId((v) => v + 1);
  }, [params]);

  const onStartStop = useCallback(() => {
    setRunning((state) => !state);
  }, []);

  const setParam = useCallback((key, value) => {
    setParams((previous) => ({ ...previous, [key]: value }));
  }, []);

  useLiveControls("physics.mechanics.gyroscope", {
    read: () => ({
      running, parameters: { ...params, showAnalysis },
      elapsedSeconds: frameRef.current.t, physics: { ...frameRef.current },
    }),
    configure: ({ showAnalysis: analysis, ...patch }) => {
      if (analysis !== undefined) setShowAnalysis(analysis);
      if (!Object.keys(patch).length) return;
      const next = { ...params, ...patch };
      frameRef.current = stepGyroscope(frameRef.current, next, 0);
      setPhysicsState(frameRef.current);
      setParams(next);
    },
    play: () => setRunning(true),
    pause: () => setRunning(false),
    advance: (seconds) => {
      const count = Math.ceil(seconds * DEFAULT_CHART_CONFIG.sampleRate);
      for (let i = 0; i < count; i++) {
        frameRef.current = stepGyroscope(frameRef.current, params, seconds / count);
        pushCapped(samplesRef.current, frameRef.current, DEFAULT_CHART_CONFIG.maxPoints);
      }
      setPhysicsState(frameRef.current);
      setChartData([...samplesRef.current]);
    },
    reset: onReset,
  });

  return (
    <div
      className="h-full w-full overflow-y-auto bg-[radial-gradient(circle_at_50%_18%,#17213b_0%,#070b17_36%,#03050b_76%)] text-slate-100"
      data-gyroscope-layout="v2"
    >
      <div className="mx-auto flex min-h-full w-full max-w-[1800px] flex-col px-3 pb-3 pt-3 sm:px-4 sm:pb-4 lg:px-5 lg:pb-5">
        <header className="flex min-h-14 shrink-0 items-center justify-between gap-3 pl-14 sm:pl-16">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-black tracking-tight text-white sm:text-xl">
              Scientific Gyroscope
            </h1>
            <p className="mt-0.5 hidden text-xs text-slate-400 sm:block">
              Steady precession · tilt measured from horizontal
            </p>
          </div>

          {initialMcp.embeddedMcpApp && (
            <div className="shrink-0 rounded-full border border-cyan-300/25 bg-cyan-400/10 px-3 py-1.5 text-[11px] font-bold text-cyan-200 backdrop-blur-xl">
              <span className="sm:hidden">MCP</span>
              <span className="hidden sm:inline">MCP configured</span>
            </div>
          )}
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_276px] xl:grid-cols-[minmax(0,1fr)_288px]">
          <section
            className="relative flex min-w-0 flex-col overflow-hidden rounded-[24px] border border-white/10 bg-black/20 shadow-[0_28px_80px_rgba(0,0,0,0.35)]"
            data-agent-surface="gyroscope-stage"
          >
            <div className="relative min-h-[320px] flex-1 overflow-hidden">
              <Canvas
                shadows
                dpr={[1, 1.5]}
                camera={{ position: [1.72, 1.49, 2.05], fov: 31 }}
              >
                <PhysicsController
                  running={running}
                  frameRef={frameRef}
                  resetId={resetId}
                  samplesRef={samplesRef}
                  setPhysicsState={setPhysicsState}
                  setChartData={setChartData}
                  params={params}
                />

                <ModelCamera />
                <StudioLighting />
                <ambientLight intensity={0.65} />
                <directionalLight
                  position={[4, 7, 5]}
                  intensity={1.55}
                  castShadow
                  shadow-bias={-0.0001}
                />
                <pointLight position={[-3, 2, 2]} intensity={0.45} color="#67e8f9" />
              </Canvas>
            </div>

            <div className="mb-3 w-[94%] max-w-[560px] shrink-0 self-center">
              <PhysicsHud state={physicsState} />
            </div>

            <div role="status" className="order-first mx-3 mt-3 shrink-0 rounded-xl bg-slate-950/80 px-3 py-1.5 text-xs text-slate-100">
              {physicsState.validity === "unavailable"
                ? "Precession unavailable at this spin. Increase the spin speed or disk mass."
                : physicsState.validity === "slow"
                  ? "Slow spin. The fast-spin precession estimate may be inaccurate."
                  : "Steady fast-spin approximation. Tilt is measured from horizontal."}
              <span className="block text-[11px] text-slate-300">
                0.2 kg at 0.4 m · arrow lengths illustrative
              </span>
            </div>
          </section>

          <aside
            className="min-h-0 rounded-[24px] border border-white/10 bg-white/[0.035] p-3 shadow-[0_24px_60px_rgba(0,0,0,0.24)] backdrop-blur-2xl sm:p-4"
            data-gyroscope-controls="true"
          >
            <Controls
              params={params}
              setParam={setParam}
              running={running}
              onStartStop={onStartStop}
              onReset={onReset}
              t={physicsState.t}
            />

            <div className="mt-3 border-t border-white/10 pt-3">
              <button
                type="button"
                className="flex min-h-11 w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm font-bold text-slate-300 transition hover:bg-white/[0.07] hover:text-white"
                aria-expanded={showAnalysis}
                onClick={() => setShowAnalysis((value) => !value)}
              >
                <span>Physical analysis</span>
                {showAnalysis ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              </button>

              {showAnalysis && (
                <div className="mt-3">
                  <Charts data={chartData} />
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

const PhysicsHud = React.memo(({ state }) => (
  <div
    className="pointer-events-auto grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-slate-950/35 p-2 shadow-xl backdrop-blur-2xl sm:gap-2 sm:p-2.5"
    data-gyroscope-hud="true"
  >
    <Metric label="Spin ω" value={state.omega} unit="rad/s" />
    <Metric label="Tilt θ" value={state.tilt} unit="°" accent="text-cyan-300" />
    <Metric label="Est. Ω" value={state.Omega} unit="rad/s" accent="text-amber-300" />
    <div className="hidden sm:block">
      <Metric label="Momentum L" value={state.L} unit="kg·m²/s" accent="text-sky-300" />
    </div>
    <div className="hidden sm:block">
      <Metric label="Torque τ" value={state.tau} unit="N·m" accent="text-rose-300" />
    </div>
    <div className="hidden sm:block">
      <Metric label="Time" value={state.t} unit="s" />
    </div>
  </div>
));

function Metric({ label, value, unit, accent = "text-white" }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/[0.06] bg-white/[0.035] px-2 py-2 sm:px-2.5">
      <div className="truncate text-[9px] font-bold uppercase tracking-[0.11em] text-white/40 sm:text-[10px]">
        {label}
      </div>
      <div className={`mt-0.5 truncate font-mono text-[12px] font-bold sm:text-sm ${accent}`}>
        {Number.isFinite(value) ? formatNumber(value) : "—"}
        {Number.isFinite(value) && (
          <span className="ml-1 text-[9px] font-medium text-white/35 sm:text-[10px]">
            {unit}
          </span>
        )}
      </div>
    </div>
  );
}

function PhysicsController({
  running,
  frameRef,
  resetId,
  samplesRef,
  setPhysicsState,
  setChartData,
  params,
}) {
  const outerRef = useRef();
  const innerRef = useRef();
  const rotorRef = useRef();
  const nextUi = useRef(0);
  const nextSample = useRef(0);
  const lastParams = useRef(null);
  const wasRunning = useRef(false);

  useFrame((_, delta) => {
    const changed = params !== lastParams.current;
    const dt = running ? Math.min(delta, 0.05) : 0;
    const frame = running || changed
      ? stepGyroscope(frameRef.current, params, dt)
      : frameRef.current;
    frameRef.current = frame;
    if (innerRef.current) innerRef.current.rotation.z = frame.currentTilt;
    if (rotorRef.current) rotorRef.current.rotation.x = frame.spin;
    if (outerRef.current) outerRef.current.rotation.y = frame.prec;

    if (!running && frame.t === 0) {
      nextSample.current = 0;
      nextUi.current = 0;
    }
    if (running && frame.t >= nextSample.current) {
      pushCapped(samplesRef.current, frame, DEFAULT_CHART_CONFIG.maxPoints);
      nextSample.current = frame.t + 1 / DEFAULT_CHART_CONFIG.sampleRate;
    }
    if (changed || running !== wasRunning.current || (running && frame.t >= nextUi.current)) {
      setPhysicsState(frame);
      setChartData([...samplesRef.current]);
      nextUi.current = frame.t + 0.1;
    }
    lastParams.current = params;
    wasRunning.current = running;
  });

  return (
    <GyroModel
      outerRef={outerRef}
      innerRef={innerRef}
      rotorRef={rotorRef}
      params={params}
      resetId={resetId}
    />
  );
}
