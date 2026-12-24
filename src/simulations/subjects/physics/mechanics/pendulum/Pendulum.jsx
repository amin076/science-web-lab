// src/simulations/subjects/physics/mechanics/pendulum/Pendulum.jsx

import React, { useEffect, useRef, useState } from "react";
import { TrendingUp } from "lucide-react";

import Controls from "./Controls";
import SimulationCanvas from "./SimulationCanvas";
import Telemetry from "./Telemetry";
import GraphPanel from "./GraphPanel";
import { degToRad } from "./utils";
import { readEmbeddedMcpParameters } from "@/platform/agent";
import { useAgentSimulationTools } from "@/webmcp/useAgentSimulationTools.js";
import AgentCanvasRecorder from "@/components/shared/video/AgentCanvasRecorder.jsx";

import {useRemoteSimulationSession} from "@/platform/control/useRemoteSimulationSession.js";
import {pendulumAlpha,stepPendulumState,samplePendulum} from "@/esbiko-physics/mechanics/simplePendulumModel.js";
const PENDULUM_AGENT_PARAMETERS = Object.freeze({
  lengthM: { type: "number", minimum: 0.5, maximum: 3 },
  massKg: { type: "number", minimum: 0.1, maximum: 10 },
  entryAngle: { type: "number", minimum: -170, maximum: 170 },
  elasticity: { type: "number", minimum: 0.98, maximum: 1 },
  pxPerMeter: { type: "number", minimum: 100, maximum: 250 },
  bobRadius: { type: "number", minimum: 10, maximum: 50 },
  trailLen: { type: "number", minimum: 0, maximum: 400 },
  showVectors: { type: "boolean" },
  showTrail: { type: "boolean" },
  showGraph: { type: "boolean" },
});

export default function Pendulum() {
  const initialMcpStateRef = useRef(null);

  if (!initialMcpStateRef.current) {
    initialMcpStateRef.current = readEmbeddedMcpParameters(
      "physics.mechanics.simple-pendulum",
      {
        lengthM: 2.1,
        massKg: 2,
        entryAngle: 38,
        elasticity: 1,
      },
    );
  }

  const initialMcpState = initialMcpStateRef.current;
  const [running, setRunning] = useState(false);

  const [lengthM, setLengthM] = useState(initialMcpState.values.lengthM);
  const [massKg, setMassKg] = useState(initialMcpState.values.massKg);
  const [entryAngle, setEntryAngle] = useState(initialMcpState.values.entryAngle);
  const [elasticity, setElasticity] = useState(initialMcpState.values.elasticity);

  const [pxPerMeter, setPxPerMeter] = useState(160);
  const [bobRadius, setBobRadius] = useState(22);
  const [trailLen, setTrailLen] = useState(200);

  const [showVectors, setShowVectors] = useState(true);
  const [showTrail, setShowTrail] = useState(true);
  const [showGraph, setShowGraph] = useState(false);

  const videoRef = useRef(null);
  const agentStateRef = useRef({});
  agentStateRef.current = { running, lengthM, massKg, entryAngle, elasticity,
    pxPerMeter, bobRadius, trailLen, showVectors, showTrail, showGraph };

  const canvasRef = useRef(null);
  const hudRef = useRef(null);
  const graphRef = useRef(null);
  const rafRef = useRef(0);

  const engine = useRef({
    theta: degToRad(entryAngle),
    omega: 0,
    alpha: pendulumAlpha({theta:degToRad(entryAngle),omega:0},{lengthM,elasticity}),
    lastT: 0,

    // ✅ stable sim clock (seconds)
    tSec: 0,

    trail: [],
    history: [],

    lastTheta: degToRad(entryAngle),
    flashIntensity: 0,
  });

  const drawFrameRef = useRef(null);
  const remoteFrameRef = useRef(0);
  useEffect(() => () => cancelAnimationFrame(remoteFrameRef.current), []);
  const remote=useRemoteSimulationSession(snapshot=>{
    const p=snapshot.parameters;
    const setters={lengthM:setLengthM,massKg:setMassKg,entryAngle:setEntryAngle,elasticity:setElasticity,
      pxPerMeter:setPxPerMeter,bobRadius:setBobRadius,trailLen:setTrailLen,showVectors:setShowVectors,showTrail:setShowTrail,showGraph:setShowGraph};
    for(const [key,value] of Object.entries(p))setters[key]?.(value);
    if(snapshot.state.tSec<engine.current.tSec){engine.current.trail=[];engine.current.history=[];}
    Object.assign(engine.current, snapshot.state, { parameters: p });
    setRunning(snapshot.running);
    samplePendulum(engine.current, p, engine.current.history);
    cancelAnimationFrame(remoteFrameRef.current);
    remoteFrameRef.current = requestAnimationFrame(() => drawFrameRef.current?.());
  });
  const changeParameter=(key,setter)=>value=>remote.requested
    ? remote.command("configure",{parameters:{[key]:value}}).catch(e=>console.warn(e.message)):setter(value);
  const togglePlayback=()=>remote.requested?remote.command(running?"pause":"play").catch(e=>console.warn(e.message)):setRunning(v=>!v);
  const resetExperiment=()=>remote.requested?remote.command("reset").catch(e=>console.warn(e.message)):(setRunning(false),resetPhysics());
  const drawFrame = (s = engine.current) => {
    const parameters = remote.requested && s.parameters ? s.parameters : {lengthM, massKg, elasticity};
    const physics = samplePendulum(s, parameters, s.history);
    s.alpha = physics.alpha;
    canvasRef.current?.draw(s, showVectors, showTrail);
    hudRef.current?.update(s, physics);
    if (showGraph) graphRef.current?.update(s.history);
  };

  drawFrameRef.current=()=>drawFrame(engine.current);

  const resetPhysics = () => {
    const s = engine.current;
    s.theta = degToRad(entryAngle);
    s.lastTheta = s.theta;
    s.omega = 0;
    s.alpha = pendulumAlpha(s,{lengthM,elasticity});
    s.tSec = 0; // ✅ reset time
    s.trail = [];
    s.history = [];
    s.flashIntensity = 0;
    drawFrame(s);
  };

  useEffect(() => {
    if (!running && !remote.requested) resetPhysics();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entryAngle]);

  useEffect(() => {
    if (running && !remote.requested) {
      engine.current.lastT = performance.now();
      rafRef.current = requestAnimationFrame(loop);
    } else {
      cancelAnimationFrame(rafRef.current);
    }
    return () => cancelAnimationFrame(rafRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, remote.requested, lengthM, massKg, elasticity, showGraph, showVectors, showTrail, pxPerMeter]);

  const loop = (tNow) => {
    rafRef.current = requestAnimationFrame(loop);

    const s = engine.current;
    let dt = (tNow - s.lastT) / 1000;
    s.lastT = tNow;
    if (dt <= 0 || dt > 0.05) dt = 0.016;

    stepPendulumState(s,{lengthM,massKg,elasticity},dt);

    // flash
    if (
      Math.sign(s.lastTheta) !== Math.sign(s.theta) &&
      Math.abs(s.omega) > 0.05
    ) {
      s.flashIntensity = 1;
    }
    s.lastTheta = s.theta;
    s.flashIntensity = Math.max(0, s.flashIntensity - 3 * dt);

    drawFrame(s);
  };
  useEffect(() => {
    if (!running) {
      drawFrame(engine.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    running,
    elasticity,
    massKg,
    lengthM,
    pxPerMeter,
    bobRadius,
    showVectors,
    showGraph,
    showTrail,
    trailLen,
  ]);

  const webMcpStatus = useAgentSimulationTools({
    simulationId: "physics.mechanics.simple-pendulum",
    prefix: "esbiko_pendulum",
    properties: PENDULUM_AGENT_PARAMETERS,
    actions: {
      getState: () => ({
        simulationId: "physics.mechanics.simple-pendulum",
        ...agentStateRef.current,
        thetaRadians: engine.current.theta,
        angularVelocity: engine.current.omega,
        angularAccelerationRadps2: pendulumAlpha(engine.current,engine.current.parameters ?? agentStateRef.current),
        elapsedSeconds: engine.current.tSec,
        recording: videoRef.current?.getVideoStatus() || null,
      }),
      configure: (values) => {
        if(remote.requested)return remote.command("configure",{parameters:values});
        if ("entryAngle" in values && agentStateRef.current.running) {
          throw new Error("Pause the pendulum before changing its initial angle.");
        }
        const setters = { lengthM: setLengthM, massKg: setMassKg,
          entryAngle: setEntryAngle, elasticity: setElasticity,
          pxPerMeter: setPxPerMeter, bobRadius: setBobRadius,
          trailLen: setTrailLen, showVectors: setShowVectors,
          showTrail: setShowTrail, showGraph: setShowGraph };
        Object.entries(values).forEach(([key, value]) => setters[key](value));
        return { accepted: values };
      },
      setPlayback: ({ running: next }) => {
        if (typeof next !== "boolean") throw new Error("running must be a boolean.");
        if(remote.requested)return remote.command(next?"play":"pause");
        setRunning(next);
        return { running: next };
      },
      reset: () => { if(remote.requested)return remote.command("reset"); setRunning(false); resetPhysics(); return { running: false, reset: true }; },
      startVideo: ({ mode } = {}) => videoRef.current?.startVideo({ mode }),
      getVideoStatus: () => videoRef.current?.getVideoStatus(),
      stopVideo: () => videoRef.current?.stopVideo(),
      downloadVideo: () => videoRef.current?.downloadVideo(),
    },
  });

  // ✅ initial draw (still kept)
  useEffect(() => {
    drawFrame(engine.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div data-remote-status={remote.status} data-session-time={engine.current.tSec} className="flex h-full w-full min-w-0 flex-col lg:flex-row bg-[#020617] text-white overflow-y-auto lg:overflow-hidden">
      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 8px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: linear-gradient(180deg, rgba(34,211,238,.6), rgba(99,102,241,.6));
          border-radius: 999px;
        }
      `}</style>

      <div className="relative w-full min-w-0 shrink-0 lg:flex-1 lg:min-h-0 lg:h-full overflow-y-auto custom-scrollbar">
        <div className="relative h-[min(58dvh,480px)] min-h-[280px] w-full overflow-hidden lg:h-[min(68dvh,650px)]">
        {initialMcpState.embeddedMcpApp && (
          <div className="absolute left-4 top-4 z-30 rounded-lg border border-cyan-400/30 bg-slate-950/80 px-3 py-2 text-xs text-cyan-200 backdrop-blur">
            MCP configured · L={lengthM.toFixed(2)}m · m={massKg.toFixed(1)}kg · θ₀={entryAngle.toFixed(0)}°
          </div>
        )}

        <SimulationCanvas
          ref={canvasRef}
          lengthM={lengthM}
          pxPerMeter={pxPerMeter}
          bobRadius={bobRadius}
          trailLen={trailLen} // ✅ IMPORTANT: now Trail Length slider works
          onReady={() => drawFrame(engine.current)} // ✅ fixes "invisible until change something"
        />

        </div>
        <Telemetry ref={hudRef} />

        {showGraph ? (
          <GraphPanel ref={graphRef} onClose={() => setShowGraph(false)} />
        ) : (
          <button
            onClick={() => setShowGraph(true)}
            className="mx-4 my-3 flex items-center gap-2 bg-slate-900/80 px-4 py-2 rounded-lg border border-white/20 text-cyan-400 hover:bg-slate-800"
          >
            <TrendingUp size={20} /> <span className="text-sm">Show physics graphs</span>
          </button>
        )}
      </div>
      <Controls
        running={running}
        recordingControls={<AgentCanvasRecorder ref={videoRef} canvasSelector=".pendulum-record-canvas" filePrefix="esbiko-pendulum" />}
        webMcpStatus={webMcpStatus}
        toggleRun={togglePlayback}
        onReset={resetExperiment}
        lengthM={lengthM}
        setLengthM={changeParameter("lengthM",setLengthM)}
        massKg={massKg}
        setMassKg={changeParameter("massKg",setMassKg)}
        entryAngle={entryAngle}
        setEntryAngle={changeParameter("entryAngle",setEntryAngle)}
        elasticity={elasticity}
        setElasticity={changeParameter("elasticity",setElasticity)}
        pxPerMeter={pxPerMeter}
        setPxPerMeter={changeParameter("pxPerMeter",setPxPerMeter)}
        bobRadius={bobRadius}
        setBobRadius={changeParameter("bobRadius",setBobRadius)}
        trailLen={trailLen}
        setTrailLen={changeParameter("trailLen",setTrailLen)}
        showVectors={showVectors}
        setShowVectors={changeParameter("showVectors",setShowVectors)}
        showTrail={showTrail}
        setShowTrail={changeParameter("showTrail",setShowTrail)}
      />

    </div>
  );
}
