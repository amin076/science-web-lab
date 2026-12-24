import { useLiveControls } from "@/platform/control/useLiveControls.js";
import React, { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { readEmbeddedMcpParameters } from "@/platform/agent";
import { createSafeToolExecutor, registerWebMcpTools, getDocumentModelContext } from "@/webmcp/registerWebMcpTools.js";

import SurfaceWavesControlPanel from "./SurfaceWavesDoubleSlitControlPanel";

import {
  createWaveState,
  clearWave,
  buildDoubleSlitObstacle,
  zeroInsideObstacles,
  injectPulse,
  stepWave,
  slitGeometry,
  buildDampingMap,
} from "./surfaceWaves.physics";
import { renderWaveToImageData } from "./waveRender";

export default function SurfaceWavesDoubleSlit() {
  // Resolution
  const SIM_W = 400;
  const SIM_H = 240;

  const canvasRef = useRef(null);
  const offscreenRef = useRef(null);
  const imgRef = useRef(null);
  const rafRef = useRef(null);
  const lastRef = useRef(0);
  const stateRef = useRef(null);

  const initialMcp = useMemo(() => readEmbeddedMcpParameters(
    "physics.waves.surface-waves-double-slit", {
      sourceMode: "continuous", amplitude: 1.5, frequency: 1.5, waveSpeed: 12,
      damping: 0.015, barrierEnabled: true, barrierX01: 0.5,
      barrierThickness: 3, slitGap: 30, slitWidth: 8,
    }), []);
  const [isSimulating, setIsSimulating] = useState(
    () => !new URLSearchParams(window.location.search).get("remoteSessionId")
  );
  const [sourceMode, setSourceMode] = useState(initialMcp.values.sourceMode);
  const [amplitude, setAmplitude] = useState(initialMcp.values.amplitude);
  const [frequency, setFrequency] = useState(initialMcp.values.frequency);
  const [waveSpeed, setWaveSpeed] = useState(initialMcp.values.waveSpeed);
  const [damping, setDamping] = useState(initialMcp.values.damping);
  const [barrierEnabled, setBarrierEnabled] = useState(initialMcp.values.barrierEnabled);
  const [barrierX01, setBarrierX01] = useState(initialMcp.values.barrierX01);
  const [barrierThickness, setBarrierThickness] = useState(initialMcp.values.barrierThickness);
  const initialSlits = slitGeometry(SIM_H, initialMcp.values.slitGap, initialMcp.values.slitWidth);
  const [slitGap, setSlitGap] = useState(initialSlits.offset);
  const [slitWidth, setSlitWidth] = useState(initialSlits.radius);
  const [adjusted, setAdjusted] = useState(initialSlits.adjusted);
  const slits = slitGeometry(SIM_H, slitGap, slitWidth);

  const agentLiveRef = useRef({});
  agentLiveRef.current = { running: isSimulating, sourceMode, amplitude, frequency, waveSpeed,
    damping, barrierEnabled, barrierX01, barrierThickness, slitGap, slitWidth,
    separationCells: slits.separationCells, widthCells: slits.widthCells, adjusted };
  const agentSettersRef = useRef({});
  agentSettersRef.current = { sourceMode: setSourceMode, amplitude: setAmplitude,
    frequency: setFrequency, waveSpeed: setWaveSpeed, damping: setDamping,
    barrierEnabled: setBarrierEnabled, barrierX01: setBarrierX01,
    barrierThickness: setBarrierThickness, slitGap: setSlitGap, slitWidth: setSlitWidth };

  const applyTankSettings = useCallback(values => {
    const next = { ...agentLiveRef.current, ...values };
    const geometry = slitGeometry(SIM_H, next.slitGap, next.slitWidth);
    if (geometry.adjusted || !Number.isInteger(next.barrierThickness))
      throw new Error("Use integer cells. Maximum slitWidth for this gap: " + Math.min(40, geometry.maxRadius));
    for (const [key,value] of Object.entries(values)) agentSettersRef.current[key](value);
    setAdjusted(false);
    agentLiveRef.current = { ...next, adjusted: false,
      widthCells: geometry.widthCells, separationCells: geometry.separationCells };
  }, []);
  const lastPulse = useRef(null);
  useLiveControls("physics.waves.surface-waves-double-slit", {
    read: () => {
      const { running, separationCells, widthCells, adjusted, ...parameters } = agentLiveRef.current;
      const wave = stateRef.current;
      return {
        parameters: { ...parameters, ...lastPulse.current }, running, separationCells, widthCells, adjusted,
        sourceDisplacement: wave?.u[Math.floor(SIM_H / 2) * SIM_W + 15] ?? null,
        elapsedSeconds: wave?.t ?? 0,
        centerDisplacement: wave?.u[Math.floor(SIM_H / 2) * SIM_W + Math.floor(SIM_W / 2)] ?? null,
        downstreamDisplacement: wave?.u[Math.floor(SIM_H / 2) * SIM_W + Math.floor(0.75 * SIM_W)] ?? null,
      };
    },
    configure: ({ pulseX, pulseY, ...patch }) => {
      if ((pulseX === undefined) !== (pulseY === undefined)) throw Error("Both pulse coordinates are required");
      if (pulseX !== undefined) {
        if ((patch.sourceMode ?? agentLiveRef.current.sourceMode) !== "click")
          throw Error("Choose click mode to inject a pulse");
        if (!stateRef.current) throw Error("Wave grid not ready");
      }
      applyTankSettings(patch);
      if (pulseX !== undefined) {
        injectPulse(stateRef.current, pulseX, pulseY, agentLiveRef.current.amplitude * 5, 8);
        lastPulse.current = { pulseX, pulseY };
      }
    },
    play: () => setIsSimulating(true),
    pause: () => setIsSimulating(false),
    advance: seconds => {
      if (!stateRef.current) throw Error("Wave grid not ready");
      setIsSimulating(false);
      stepWave(stateRef.current, getPhysicsParams(), seconds);
    },
    reset: () => {
      setIsSimulating(false);
      if (stateRef.current) clearWave(stateRef.current);
      lastPulse.current = null;
    },
  });

  useEffect(() => {
    const controller = new AbortController();
    const rules = {
      sourceMode: { type: "string", enum: ["continuous", "click"] },
      amplitude: { type: "number", minimum: 0.1, maximum: 3 },
      frequency: { type: "number", minimum: 0.2, maximum: 5 },
      waveSpeed: { type: "number", minimum: 1, maximum: 20 },
      damping: { type: "number", minimum: 0, maximum: 0.1 },
      barrierEnabled: { type: "boolean" },
      barrierX01: { type: "number", minimum: 0.1, maximum: 0.9 },
      barrierThickness: { type: "integer", minimum: 1, maximum: 10 },
      slitGap: { type: "integer", minimum: 10, maximum: 100 },
      slitWidth: { type: "integer", minimum: 2, maximum: 40 },
    };
    const empty = { type: "object", properties: {}, additionalProperties: false };
    const tools = [
      {
        name: "esbiko_ripple_get_state",
        description: "Read actual live ripple tank wave, source, damping and slit settings.",
        inputSchema: empty,
        annotations: { readOnlyHint: true },
        execute: createSafeToolExecutor("ripple_get_state", async () => ({
          simulationId: "physics.waves.surface-waves-double-slit", ...agentLiveRef.current,
        })),
      },
      {
        name: "esbiko_ripple_configure",
        description: "Set ripple tank controls. slitGap is each centre offset, slitWidth the half-width in cells. Actual width is 2*slitWidth+1. Use integer cell counts that keep both openings separate and inside the grid.",
        inputSchema: { type: "object", properties: rules, additionalProperties: false },
        execute: createSafeToolExecutor("ripple_configure", async (values) => {
          if (!values || typeof values !== "object" || Array.isArray(values)) throw new Error("Expected ripple tank configuration object.");
          for (const [key, value] of Object.entries(values)) {
            const rule = rules[key];
            if (!rule || (rule.type === "integer"
                ? !Number.isInteger(value) || value < rule.minimum || value > rule.maximum
                : typeof value !== rule.type) || (rule.enum && !rule.enum.includes(value)) ||
                (rule.type === "number" && (!Number.isFinite(value) || value < rule.minimum || value > rule.maximum))) {
              throw new Error("Invalid ripple parameter: " + key);
            }
          }
          applyTankSettings(values);
          return { accepted: values };
        }),
      },
      {
        name: "esbiko_ripple_set_playback",
        description: "Run or pause wave propagation.",
        inputSchema: { type: "object", properties: { running: { type: "boolean" } },
          required: ["running"], additionalProperties: false },
        execute: createSafeToolExecutor("ripple_set_playback", async ({ running }) => {
          if (typeof running !== "boolean") throw new Error("running must be boolean");
          setIsSimulating(running);
          agentLiveRef.current = { ...agentLiveRef.current, running };
          return { running };
        }),
      },
      {
        name: "esbiko_ripple_reset",
        description: "Clear the wave surface and resume the existing settings.",
        inputSchema: empty,
        execute: createSafeToolExecutor("ripple_reset", async () => {
          if (stateRef.current) clearWave(stateRef.current);
          setIsSimulating(true);
          agentLiveRef.current = { ...agentLiveRef.current, running: true };
          return { reset: true, running: true };
        }),
      },
    ];
    registerWebMcpTools({modelContext:getDocumentModelContext(),tools,signal:controller.signal})
      .catch((error)=>{if(!controller.signal.aborted)console.warn("Ripple WebMCP:",error);});
    return () => controller.abort();
  }, [applyTankSettings]);

  const getPhysicsParams = useCallback(
    () => ({
      sourceMode,
      sourceShape: "plane",
      sourceX: 15,
      sourceY: SIM_H / 2,
      amplitude,
      frequency,
      waveSpeed,
      damping,
      wallX: Math.floor(barrierX01 * SIM_W),
      thickness: barrierThickness,
      slitSeparation: slitGap,
      slitSize: slitWidth,
      enabled: barrierEnabled,
    }),
    [
      sourceMode,
      amplitude,
      frequency,
      waveSpeed,
      damping,
      barrierEnabled,
      barrierX01,
      barrierThickness,
      slitGap,
      slitWidth,
    ]
  );

  // Init
  useEffect(() => {
    stateRef.current = createWaveState(SIM_W, SIM_H);
    buildDampingMap(stateRef.current);

    const off = document.createElement("canvas");
    off.width = SIM_W;
    off.height = SIM_H;
    offscreenRef.current = off;

    const offCtx = off.getContext("2d", { alpha: false });
    imgRef.current = offCtx.createImageData(SIM_W, SIM_H);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Update Geometry
  useEffect(() => {
    const st = stateRef.current;
    if (!st) return;
    const p = getPhysicsParams();
    buildDoubleSlitObstacle(st.obstacles, SIM_W, SIM_H, {
      enabled: p.enabled,
      wallX: p.wallX,
      thickness: p.thickness,
      slitSize: p.slitSize,
      slitSeparation: p.slitSeparation,
    });
    zeroInsideObstacles(st);
  }, [getPhysicsParams]);

  const handleReset = () => {
    const st = stateRef.current;
    if (st) clearWave(st);
    lastPulse.current = null;
    setIsSimulating(true);
  };

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const off = offscreenRef.current;
    const img = imgRef.current;
    const st = stateRef.current;
    if (!canvas || !off || !img || !st) return;

    const ctx = canvas.getContext("2d");
    const offCtx = off.getContext("2d", { alpha: false });

    const now = performance.now();
    // Ignore background time. Limit catch-up to avoid freezing on resume.
    const dt = Math.min((now - (lastRef.current || now)) / 1000, 0.25);
    lastRef.current = now;

    if (isSimulating) {
      stepWave(st, getPhysicsParams(), dt);
    }

    renderWaveToImageData(st, img, { colorScale: 3.5 });
    offCtx.putImageData(img, 0, 0);

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(off, 0, 0, canvas.width, canvas.height);
    ctx.restore();

    rafRef.current = requestAnimationFrame(draw);
  }, [isSimulating, getPhysicsParams]);

  useEffect(() => {
    rafRef.current = requestAnimationFrame(draw);
    return () => rafRef.current && cancelAnimationFrame(rafRef.current);
  }, [draw]);

  const onCanvasClick = (e) => {
    if (sourceMode !== "click") return;
    const canvas = canvasRef.current;
    const st = stateRef.current;
    if (!canvas || !st) return;
    const rect = canvas.getBoundingClientRect();
    // object-contain centers the image. Ignore taps in its letterbox margins.
    const scale = Math.min(rect.width / SIM_W, rect.height / SIM_H);
    if (!scale) return;
    const x = Math.floor((e.clientX - rect.left - (rect.width - SIM_W * scale) / 2) / scale);
    const y = Math.floor((e.clientY - rect.top - (rect.height - SIM_H * scale) / 2) / scale);
    if (x < 0 || x >= SIM_W || y < 0 || y >= SIM_H) return;
    injectPulse(st, x, y, amplitude * 5, 8);
    lastPulse.current = { pulseX: x, pulseY: y };
  };

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto bg-black text-white md:flex-row md:overflow-hidden">
      {/* Stack the tank above its controls on narrow screens. */}
      <div className="relative aspect-[5/3] w-full min-w-0 flex-none bg-[#050505] shadow-inner md:aspect-auto md:w-auto md:flex-1">
        <canvas
          ref={canvasRef}
          width={800}
          height={480}
          onClick={onCanvasClick}
          className={`h-full w-full object-contain ${
            sourceMode === "click" ? "cursor-crosshair" : "cursor-default"
          }`}
        />

        {/* Subtle grid info overlay */}
        <div className="pointer-events-none absolute bottom-4 left-4 rounded-full bg-black/40 px-3 py-1 text-[10px] font-mono text-white/30 backdrop-blur-sm">
          {SIM_W}x{SIM_H} FDTD
        </div>
      </div>

      <div className="min-h-[340px] w-full flex-1 border-t border-white/10 md:min-h-0 md:w-[320px] md:flex-none md:border-l md:border-t-0">
        <SurfaceWavesControlPanel
          // Pass playback props
          isSimulating={isSimulating}
          onToggle={() => setIsSimulating(!isSimulating)}
          onReset={handleReset}
          // Pass Settings props
          sourceMode={sourceMode}
          setSourceMode={setSourceMode}
          amplitude={amplitude}
          setAmplitude={setAmplitude}
          frequency={frequency}
          setFrequency={setFrequency}
          waveSpeed={waveSpeed}
          setWaveSpeed={setWaveSpeed}
          damping={damping}
          setDamping={setDamping}
          barrierEnabled={barrierEnabled}
          setBarrierEnabled={setBarrierEnabled}
          barrierX01={barrierX01}
          setBarrierX01={setBarrierX01}
          barrierThickness={barrierThickness}
          setBarrierThickness={setBarrierThickness}
          slitGap={slitGap}
          setSlitGap={gap => {
            const next = slitGeometry(SIM_H, gap, slitWidth);
            setSlitGap(next.offset);
            setSlitWidth(next.radius);
            setAdjusted(next.adjusted);
          }}
          slitWidth={slitWidth}
          setSlitWidth={size => { setSlitWidth(size); setAdjusted(false); }}
          slits={slits}
          adjusted={adjusted}
        />
      </div>
    </div>
  );
}
