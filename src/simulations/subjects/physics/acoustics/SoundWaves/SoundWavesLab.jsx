import { useLiveControls } from "@/platform/control/useLiveControls.js";
import React, { useState, useEffect, useRef } from "react";
import { createSoundPlayer } from "./soundPlayer.js";
import { motion, AnimatePresence } from "framer-motion";
import {
  Activity,
  Play,
  Square,
  Triangle,
  Zap,
  Pause,
  Mic,
  Settings2,
  Layers,
  Info,
} from "lucide-react";
import { readEmbeddedMcpParameters } from "@/platform/agent";

// --- Components ---

const ModeTab = ({ active, id, label, icon: Icon, onClick }) => (
  <button
    onClick={() => onClick(id)}
    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
      active === id
        ? "bg-cyan-500/20 text-cyan-400 border border-cyan-500/50 shadow-[0_0_10px_rgba(34,211,238,0.2)]"
        : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
    }`}
  >
    <Icon size={16} />
    {label}
  </button>
);

const ControlCard = ({ children, title, icon: Icon }) => (
  <div className="bg-slate-900/60 backdrop-blur-xl border border-slate-700/50 rounded-2xl p-6 shadow-xl">
    <div className="flex items-center gap-3 mb-4 text-slate-300 border-b border-slate-700/50 pb-3">
      <Icon size={18} className="text-cyan-400" />
      <h3 className="font-semibold text-sm uppercase tracking-wider">
        {title}
      </h3>
    </div>
    {children}
  </div>
);

// --- Main Simulation ---

const SoundWavesLab = () => {
  const initialMcpRef = useRef(null);

  if (!initialMcpRef.current) {
    initialMcpRef.current = readEmbeddedMcpParameters(
      "physics.acoustics.sound-waves",
      {
        mode: "generator",
        freq1: 440,
        freq2: 444,
        volume: 0.5,
        waveType: "sine",
      },
    );
  }

  const initialMcp = initialMcpRef.current;

  // --- Global State ---
  const [mode, setMode] = useState(initialMcp.values.mode); // 'generator', 'beats', 'mic'
  const [player] = useState(() => createSoundPlayer());
  const [audioState, setAudioState] = useState("idle");
  const isPlaying = audioState === "playing";
  const isStarting = audioState === "starting";

  // --- Generator State ---
  const [freq1, setFreq1] = useState(initialMcp.values.freq1);
  const [freq2, setFreq2] = useState(initialMcp.values.freq2); // For Beats mode
  const [volume, setVolume] = useState(initialMcp.values.volume);
  const [waveType, setWaveType] = useState(initialMcp.values.waveType);

  // The remote view plots ideal, dimensionless waveforms. Never open an audio
  // context or request a microphone from a private-session command.
  const [preview, setPreview] = useState("off");
  const [previewRevision, setPreviewRevision] = useState(0);
  const clock = useRef(0);
  const freeze = () => {
    setPreview(current => current === "off" ? "off" : "paused");
    if (isPlaying || isStarting) { player.stop(); setAudioState("idle"); }
  };
  const ensureVisual = () => {
    if (mode === "mic") throw Error("Select generator or beats for a silent preview");
    freeze();
  };
  useLiveControls("physics.acoustics.sound-waves", {
    read: () => ({
      parameters: { mode, freq1, freq2, volume, waveType },
      running: preview === "playing", elapsedSeconds: clock.current,
      audioState, preview, beatFrequencyHz: mode === "beats" ? Math.abs(freq2 - freq1) : null,
      period1Seconds: mode === "mic" ? null : 1 / freq1,
      period2Seconds: mode === "beats" ? 1 / freq2 : null,
    }),
    configure: patch => {
      if ((patch.mode ?? mode) === "mic") throw Error("Choose generator or beats for a silent preview");
      freeze();
      if (patch.mode !== undefined) setMode(patch.mode);
      if (patch.freq1 !== undefined) setFreq1(patch.freq1);
      if (patch.freq2 !== undefined) setFreq2(patch.freq2);
      if (patch.volume !== undefined) setVolume(patch.volume);
      if (patch.waveType !== undefined) setWaveType(patch.waveType);
      setPreview("paused");
    },
    play: () => { ensureVisual(); setPreview("playing"); },
    pause: freeze,
    advance: seconds => {
      ensureVisual();
      clock.current += seconds;
      setPreview("paused");
      setPreviewRevision(n => n + 1);
    },
    reset: () => {
      freeze();
      setPreview("off"); clock.current = 0;
      setMode("generator"); setFreq1(440); setFreq2(444); setVolume(0.5); setWaveType("sine");
    },
  });
  const toggleSimulation = () => {
    setPreview("off");
    if (isStarting || isPlaying) player.stop();
    else player.start({ mode, freq1, freq2, waveType, volume }, setAudioState);
  };

  const changeMode = nextMode => {
    if (nextMode === mode) return;
    setPreview("off");
    player.stop();
    setAudioState("idle");
    setMode(nextMode);
  };

  useEffect(() => {
    player.update({ mode, freq1, freq2, waveType, volume });
  }, [player, mode, freq1, freq2, waveType, volume]);

  useEffect(() => {
    const onVisibilityChange = () => { if (document.hidden) player.stop(); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", player.stop);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", player.stop);
      player.dispose();
    };
  }, [player]);

  // Draw the analyser directly. No dynamic script evaluation is needed.
  const scopeRef = useRef(null);
  useEffect(() => {
    const canvas = scopeRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let frame = 0;
    const paint = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.round(w * ratio);
      const height = Math.round(h * ratio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.setTransform(width / w, 0, 0, height / h, 0, 0);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, w, h);
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#1e293b";
      ctx.beginPath();
      for (let x = 0; x < w; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
      for (let y = 0; y < h; y += 40) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
      ctx.stroke();
      ctx.strokeStyle = "#475569";
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();
      if (!isPlaying && mode !== "mic" && preview !== "off") {
        const shape = cycles => {
          const phase = cycles % 1;
          if (waveType === "square") return phase < 0.5 ? 1 : -1;
          if (waveType === "triangle") return 2 / Math.PI * Math.asin(Math.sin(2 * Math.PI * phase));
          if (waveType === "sawtooth") return 2 * (phase - Math.floor(phase + 0.5));
          return Math.sin(2 * Math.PI * phase);
        };
        // Plot a 20 ms horizontal window. This is not an analyser measurement.
        ctx.strokeStyle = mode === "beats" ? "#f472b6" : "#22d3ee";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let x = 0; x <= w; x++) {
          const t = clock.current + x * 0.02 / w;
          const y = mode === "beats" ? (shape(freq1 * t) + shape(freq2 * t)) / 2 : shape(freq1 * t);
          ctx.lineTo(x, h * (0.5 - 0.42 * volume * y));
        }
        ctx.stroke();
        ctx.fillStyle = "#e2e8f0";
        ctx.fillText("Silent ideal waveform · 20 ms span · " + clock.current.toFixed(3) + " s", 12, 20);
        return;
      }
      const samples = isPlaying && player.readSamples();
      if (!samples || samples.length < 2) return;
      ctx.save();
      ctx.lineWidth = 3;
      ctx.shadowBlur = 15;
      ctx.strokeStyle = ctx.shadowColor = mode === "beats" ? "#f472b6" : "#22d3ee";
      ctx.beginPath();
      ctx.moveTo(0, samples[0] * h / 256);
      for (let i = 1; i < samples.length; i++) {
        ctx.lineTo(i * w / (samples.length - 1), samples[i] * h / 256);
      }
      ctx.stroke();
      ctx.restore();
    };
    let last = performance.now();
    const tick = (now = performance.now()) => {
      if (preview === "playing") clock.current += Math.max(0, Math.min(0.1, (now - last) / 1000));
      last = now;
      paint();
      if (isPlaying || preview === "playing") frame = requestAnimationFrame(tick);
    };
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    tick();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [player, mode, isPlaying, preview, previewRevision, freq1, freq2, volume, waveType]);

  return (
    <div className="relative w-full h-full overflow-y-auto bg-slate-950 text-slate-200 font-sans">
      {initialMcp.embeddedMcpApp && (
        <div className="sticky top-3 z-30 mx-auto w-fit rounded-lg border border-cyan-400/30 bg-slate-950/90 px-3 py-2 text-xs text-cyan-200">
          MCP configured · mode={mode} · f₁={freq1}Hz · f₂={freq2}Hz · {waveType}
        </div>
      )}
      <div className="max-w-7xl mx-auto p-4 md:p-8 space-y-8 pb-32">
        {/* Header & Modes */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6 border-b border-slate-800 pb-6">
          <div>
            <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 to-blue-600">
              Advanced Acoustics Lab
            </h1>
            <div className="flex gap-2 mt-4 bg-slate-900 p-1 rounded-xl border border-slate-800 inline-flex">
              <ModeTab
                active={mode}
                id="generator"
                label="Tone Generator"
                icon={Activity}
                onClick={changeMode}
              />
              <ModeTab
                active={mode}
                id="beats"
                label="Interference & Beats"
                icon={Layers}
                onClick={changeMode}
              />
              <ModeTab
                active={mode}
                id="mic"
                label="Microphone Analysis"
                icon={Mic}
                onClick={changeMode}
              />
            </div>
          </div>

          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={toggleSimulation}
            className={`px-8 py-3 rounded-full font-bold shadow-lg flex items-center gap-2 transition-all ${
              isPlaying || isStarting
                ? "bg-rose-500/20 text-rose-400 border border-rose-500/50 hover:bg-rose-500/30"
                : "bg-cyan-500 text-slate-950 hover:bg-cyan-400 hover:shadow-[0_0_20px_rgba(34,211,238,0.5)]"
            }`}
          >
            {isPlaying || isStarting ? (
              <Pause size={20} fill="currentColor" />
            ) : (
              <Play size={20} fill="currentColor" />
            )}
            {isStarting ? "Cancel start" : isPlaying ? "Stop Audio" :
              mode === "mic" ? "Start Microphone" : "Start Audio"}
          </motion.button>
        </div>

        {audioState === "error" && (
          <p role="alert" className="text-amber-300">
            {mode === "mic" ? "Microphone unavailable. Check device access or use the tone generator." :
              "Audio unavailable. Check browser audio permissions and try again."}
          </p>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* LEFT COLUMN: Controls */}
          <div className="space-y-6 lg:col-span-1">
            {/* Context Aware Controls */}
            <AnimatePresence mode="wait">
              {mode === "mic" ? (
                <motion.div
                  key="mic-controls"
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                >
                  <ControlCard title="Microphone Input" icon={Mic}>
                    <p className="text-slate-400 text-sm mb-4">
                      Visualize your own voice or ambient sounds. Whistle a pure
                      tone to see a sine wave, or speak to see complex noise
                      patterns.
                    </p>
                    <div className="bg-yellow-500/10 text-yellow-500 text-xs p-3 rounded border border-yellow-500/20">
                      Note: To prevent feedback, audio output is muted. This is
                      a visualization only.
                    </div>
                  </ControlCard>
                </motion.div>
              ) : (
                <motion.div
                  key="osc-controls"
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  className="space-y-6"
                >
                  {/* Frequency 1 */}
                  <ControlCard
                    title={
                      mode === "beats" ? "Source A Frequency" : "Frequency"
                    }
                    icon={Activity}
                  >
                    <div className="mb-6">
                      <div className="flex justify-between items-end mb-2">
                        <span className="text-3xl font-mono text-cyan-400 font-light">
                          {freq1} Hz
                        </span>
                      </div>
                      <input
                        type="range"
                        min="100"
                        max="1000"
                        step="1"
                        value={freq1}
                        onChange={(e) => setFreq1(Number(e.target.value))}
                        className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                      />
                    </div>
                  </ControlCard>

                  {/* Frequency 2 (Beats Mode Only) */}
                  {mode === "beats" && (
                    <ControlCard title="Source B Frequency" icon={Layers}>
                      <div className="mb-2">
                        <div className="flex justify-between items-end mb-2">
                          <span className="text-3xl font-mono text-pink-400 font-light">
                            {freq2} Hz
                          </span>
                        </div>
                        <input
                          type="range"
                          min="100"
                          max="1000"
                          step="1"
                          value={freq2}
                          onChange={(e) => setFreq2(Number(e.target.value))}
                          className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-pink-400"
                        />
                        <div className="mt-4 p-3 bg-pink-500/10 border border-pink-500/20 rounded-lg text-xs text-pink-200">
                          <strong>Beat Frequency:</strong>{" "}
                          {Math.abs(freq1 - freq2)} Hz
                          <br />
                          {waveType === "sine" && freq1 !== freq2
                          ? "For nearby sine tones, this is the rate of amplitude pulses."
                          : "Fundamental frequency difference."}
                        <br />Each source receives half the selected amplitude.
                        </div>
                      </div>
                    </ControlCard>
                  )}

                  {/* Common Controls */}
                  <ControlCard title="Settings" icon={Settings2}>
                    <div className="space-y-6">
                      <div>
                        <label className="text-xs text-slate-500 mb-2 block uppercase">
                          Amplitude (Volume)
                        </label>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.01"
                          value={volume}
                          onChange={(e) => setVolume(Number(e.target.value))}
                          className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-slate-400"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-slate-500 mb-2 block uppercase">
                          Wave Shape
                        </label>
                        <div className="grid grid-cols-4 gap-2">
                          {["sine", "square", "sawtooth", "triangle"].map(
                            (t) => (
                              <button
                                key={t}
                                onClick={() => setWaveType(t)}
                                className={`p-2 rounded border flex justify-center ${
                                  waveType === t
                                    ? "bg-cyan-500 text-slate-900 border-cyan-500"
                                    : "border-slate-700 text-slate-500 hover:border-slate-500"
                                }`}
                              >
                                {t === "sine" && <Activity size={18} />}
                                {t === "square" && <Square size={18} />}
                                {t === "sawtooth" && <Zap size={18} />}
                                {t === "triangle" && <Triangle size={18} />}
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    </div>
                  </ControlCard>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* RIGHT COLUMN: Visuals */}
          <div className="lg:col-span-2 space-y-6">
            <div
              className="relative rounded-2xl overflow-hidden border border-slate-700 bg-slate-950 shadow-2xl h-[350px]"
              id="canvas-container"
            >
              <div className="absolute top-4 left-4 z-10 flex items-center gap-2 bg-black/40 backdrop-blur px-3 py-1 rounded-full border border-white/10">
                <div
                  className={`w-2 h-2 rounded-full ${
                    isPlaying ? "bg-green-500 animate-pulse" : "bg-red-500"
                  }`}
                />
                <span className="text-xs font-mono text-slate-300 uppercase">
                  {mode === "mic" ? "Mic Input" : "Oscilloscope"}
                </span>
              </div>
              <canvas ref={scopeRef} aria-label="Live sound waveform" className="block w-full h-[350px]" />
            </div>

            {/* Dynamic Educational Info */}
            <motion.div
              key={mode}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-blue-900/20 border border-blue-500/20 rounded-xl p-4 flex gap-4"
            >
              <Info className="text-blue-400 shrink-0 mt-1" />
              <div className="text-sm text-slate-300 leading-relaxed">
                {mode === "generator" && (
                  <>
                    <strong>Pure Tones:</strong> A single sine wave creates a
                    smooth, pure tone. Changing the waveform adds{" "}
                    <em>harmonics</em> (overtones). Square waves add odd
                    harmonics, creating a hollow, "gamey" sound.
                  </>
                )}
                {mode === "beats" && (
                  <>
                    <strong>Interference Pattern:</strong> When two waves of
                    slightly different frequencies meet, they cycle between{" "}
                    <em>constructive interference</em> (loud) and{" "}
                    <em>destructive interference</em> (quiet). The rate of this
                    pulsing is the "Beat Frequency."
                  </>
                )}
                {mode === "mic" && (
                  <>
                    <strong>Complex Waveforms:</strong> Real-world sounds (like
                    your voice) are rarely simple sine waves. They are a messy,
                    beautiful combination of hundreds of frequencies mixed
                    together.
                  </>
                )}
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SoundWavesLab;
