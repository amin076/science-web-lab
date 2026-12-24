import { useLiveControls } from "@/platform/control/useLiveControls.js";
import React, { useEffect, useRef, useState } from "react";
import SimulationShell from "@/system/SimulationShell";
import Controls from "./Controls";
import HUD from "./HUD";
import { DEFAULT_PARAMS } from "./schema";
import {
  MAX_DT,
  PX_PER_METER,
  resizeCanvasToParentDPR,
} from "./constants";
import { useSimLoop } from "./useSimLoop";
import {
  computeForces,
  stepPulley,
  measurePulley,
  getGeometry,
  getRopeSystem,
} from "./physics";
import { renderScene } from "./render";
import { readEmbeddedMcpParameters } from "@/platform/agent";

const TABLE_HEIGHT_FROM_BOTTOM = 140;
const LOAD_BLOCK_HEIGHT = 60;
const BEAM_HEIGHT = 40;

export default function PulleySystemSimulation() {
  const canvasRef = useRef(null);
  const initialMcpRef = useRef(null);

  if (!initialMcpRef.current) {
    initialMcpRef.current = readEmbeddedMcpParameters(
      "physics.mechanics.pulley-system",
      DEFAULT_PARAMS,
    );
  }

  const initialMcp = initialMcpRef.current;
  const configuredInitialParams = {...DEFAULT_PARAMS, ...initialMcp.values};
  const [running, setRunning] = useState(false);
  const [params, setParams] = useState(configuredInitialParams);
  const paramsRef = useRef(params);
  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  const [hud, setHud] = useState(() => ({ t: 0, note: "Ready" }));
  const hudAccRef = useRef(0);

  const simRef = useRef({
    t: 0,
    y: 6.0,
    v: 0.0,
    a: 0.0,
    yMin: 1.8,
    yMax: 6.0,
  });

  const initSim = () => {
    const s = simRef.current;
    s.t = 0;
    s.v = 0;
    s.a = 0;
    s.y = s.yMax; // Start resting on the table
    hudAccRef.current = 0;
    setHud(measurePulley(s, paramsRef.current));
  };

  const step = (dt) => {
    const next = stepPulley(simRef.current, paramsRef.current, dt);
    simRef.current = next;
    return { ...next }; // Keep the HUD snapshot independent of later resizes and resets.
  };

  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { ctx, cssW, cssH } = resizeCanvasToParentDPR(canvas);
    if (!ctx || !cssW || !cssH) return;
    const p = paramsRef.current;
    const s = simRef.current;
    const forces = computeForces(s, p);
    // Model travel stays at 1.8–6 m. Fit the view to that travel, never the reverse.
    const hookOffset = p.config === "fixed" ? 0.5 : 0.65;
    const floor = BEAM_HEIGHT + (s.yMax + hookOffset) * PX_PER_METER + LOAD_BLOCK_HEIGHT;
    const scale = Math.min(cssW / 430, cssH / (floor + TABLE_HEIGHT_FROM_BOTTOM));
    const width = cssW / scale;
    const height = cssH / scale;
    const geom = getGeometry(width, s.y, s.yMax);
    const system = getRopeSystem(p, geom);

    ctx.save();
    ctx.scale(scale, scale);
    renderScene(
      ctx,
      width,
      height,
      p,
      s,
      forces,
      geom,
      system,
      0, // Rope markings start at the first attachment and move with the path.
      height - floor
    );
    ctx.restore();
  };

  const { resetClock } = useSimLoop({
    running,
    maxDt: MAX_DT,
    step,
    draw,
    onFrame: (out, dt, didStep) => {
      if (!didStep || !out) return;
      hudAccRef.current += dt;
      if (hudAccRef.current >= 1 / 15) {
        hudAccRef.current = 0;
        setHud(out);
      }
    },
  });

  const onStartStop = () => {
    setRunning((s) => !s);
    resetClock();
  };
  const onReset = () => {
    setRunning(false);
    resetClock();
    paramsRef.current = configuredInitialParams;
    setParams(configuredInitialParams);
    initSim();
    draw();
  };

  useEffect(() => {
    initSim();
    draw();
  }, []);
  useEffect(() => {
    if (!running) {
      setHud(measurePulley(simRef.current, paramsRef.current));
      draw();
    }
  }, [params, running]);

  useLiveControls("physics.mechanics.pulley-system", {
    read: () => ({
      running, parameters: { ...paramsRef.current }, elapsedSeconds: simRef.current.t,
      physics: measurePulley(simRef.current, paramsRef.current),
    }),
    configure: (patch) => {
      const next = { ...paramsRef.current, ...patch };
      paramsRef.current = next;
      setParams(next);
      resetClock();
      initSim();
      draw();
    },
    play: () => { resetClock(); setRunning(true); },
    pause: () => setRunning(false),
    advance: (seconds) => {
      const count = Math.ceil(seconds / MAX_DT);
      for (let i = 0; i < count; i++) step(seconds / count);
      setHud(measurePulley(simRef.current, paramsRef.current));
      draw();
    },
    reset: onReset,
  });

  return (
    <SimulationShell
      mobileStack
      title={<span className="hidden xl:inline">Block and Tackle</span>}
      subtitle={<span className="hidden xl:inline">Rope and Pulley system</span>}
      panelTop={
        <div className="grid grid-cols-2 gap-2">
          {initialMcp.embeddedMcpApp && (
            <div className="col-span-2 rounded-lg border border-cyan-400/30 bg-slate-950/80 px-3 py-2 text-xs text-cyan-200">
              MCP configured · {params.config} · load={params.loadMass}kg · effort={params.effortForce}N
            </div>
          )}
          <button
            onClick={onStartStop}
            className={`py-3 rounded-xl font-black ${
              running
                ? "bg-red-500/20 text-red-300"
                : "bg-emerald-500/20 text-emerald-200"
            }`}
          >
            {running ? "STOP" : "START"}
          </button>
          <button
            onClick={onReset}
            className="py-3 rounded-xl font-black bg-white/10 text-white"
          >
            RESET
          </button>
        </div>
      }
      panel={
        <div className="space-y-4">
          <Controls
            params={params}
            setParam={(k, v) => setParams((p) => ({ ...p, [k]: v }))}
          />
          <HUD hud={hud} />
        </div>
      }
    >
      <div className="relative w-full h-full">
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
    </SimulationShell>
  );
}
