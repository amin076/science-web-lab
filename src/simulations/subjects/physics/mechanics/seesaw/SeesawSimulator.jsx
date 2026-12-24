import { useLiveControls } from "@/platform/control/useLiveControls.js";
import React, { useState, useEffect, useRef, useCallback } from "react";
import SeesawControlPanel from "./SeesawControlPanel.jsx";
import {
  GRAVITY, constrainBeam, measureSeesaw, stepSeesaw, weightPosition,
  plankCenter, canvasPoint, dragPosition, pointerInCanvas,
} from "./physics.js";
import { readEmbeddedMcpParameters } from "@/platform/agent";

// ============================================================================
// --- INTERNAL CANVAS COMPONENT ---
// ============================================================================
const SimulationCanvas = ({
  width,
  height,
  onRender,
  onClick,
  onMouseMove,
}) => {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // Physics and edits drive renders. A second animation loop would redraw
    // stale values and keep requesting frames even while paused.
    ctx.clearRect(0, 0, width, height);
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, "#0f172a");
    gradient.addColorStop(1, "#1e1b4b");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    onRender(ctx, { width, height });
  }, [width, height, onRender]);

  const getMousePos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return pointerInCanvas(e, rect, width, height);
  };

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="absolute inset-0 block w-full h-full object-contain cursor-crosshair touch-none"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onClick(getMousePos(e));
      }}
      onPointerMove={(e) => onMouseMove(getMousePos(e))}
    />
  );
};

// ============================================================================
// --- INTERNAL CONTROL BAR ---
// ============================================================================
const ControlsBar = ({ isSimulating, onStart, onPause, onReset }) => (
  <div className="flex flex-wrap justify-center gap-2 md:gap-4 mb-2 md:mb-4">
    {!isSimulating ? (
      <button
        onClick={onStart}
        className="flex items-center gap-2 px-6 py-2 bg-emerald-500 hover:bg-emerald-400 text-white font-bold rounded-full shadow-lg shadow-emerald-900/50 transition-all active:scale-95"
      >
        <span>▶</span> Start
      </button>
    ) : (
      <button
        onClick={onPause}
        className="flex items-center gap-2 px-6 py-2 bg-amber-500 hover:bg-amber-400 text-white font-bold rounded-full shadow-lg shadow-amber-900/50 transition-all active:scale-95"
      >
        <span>⏸</span> Pause
      </button>
    )}
    <button
      onClick={onReset}
      className="flex items-center gap-2 px-6 py-2 bg-rose-500 hover:bg-rose-400 text-white font-bold rounded-full shadow-lg shadow-rose-900/50 transition-all active:scale-95"
    >
      <span>↺</span> Reset
    </button>
    <div className="flex items-center gap-2 px-4 py-2 bg-white/5 rounded-full border border-white/10">
      <div
        className={`w-2 h-2 rounded-full ${
          isSimulating ? "bg-green-400 animate-pulse" : "bg-gray-500"
        }`}
      ></div>
      <span className="text-xs text-gray-300 uppercase font-bold tracking-wider">
        {isSimulating ? "Running" : "Stopped"}
      </span>
    </div>
  </div>
);

// ============================================================================
// --- MAIN SIMULATOR COMPONENT ---
// ============================================================================
const SeesawSimulator = () => {
  const initialMcpRef = useRef(null);

  if (!initialMcpRef.current) {
    initialMcpRef.current = readEmbeddedMcpParameters(
      "physics.mechanics.seesaw",
      {
        fulcrumHeight: 2,
        leftArmLength: 3,
        rightArmLength: 3,
        plankMass: 10,
        damping: 0.15,
        friction: 0.08,
      },
    );
  }

  const initialMcp = initialMcpRef.current;
  const WORLD_WIDTH = 1000;
  const WORLD_HEIGHT = 600;
  const FLOOR_Y_OFFSET = 50; // Distance from bottom of canvas to "ground"

  // --- STATE ---
  const [seesawData, setSeesawData] = useState({
    fulcrumHeight: initialMcp.values.fulcrumHeight,
    leftArmLength: initialMcp.values.leftArmLength,
    rightArmLength: initialMcp.values.rightArmLength,
    angle: 0,
    angularVelocity: 0,
    angularAcceleration: 0,
    plankMass: initialMcp.values.plankMass,
    plankThickness: 0.2,
  });

  const [allWeights, setAllWeights] = useState(() => [
    { id: 1, mass: 20, color: "#F87171", placed: true, position: weightPosition(-2, initialMcp.values) },
    { id: 2, mass: 15, color: "#2DD4BF", placed: true, position: 1 },
    { id: 3, mass: 5, color: "#FBBF24", placed: false, position: 0 },
    { id: 4, mass: 10, color: "#A78BFA", placed: false, position: 0 },
    { id: 5, mass: 25, color: "#F472B6", placed: false, position: 0 },
    { id: 6, mass: 30, color: "#60A5FA", placed: false, position: 0 },
  ]);

  const [damping, setDamping] = useState(initialMcp.values.damping);
  const [friction, setFriction] = useState(initialMcp.values.friction);
  const [isSimulating, setIsSimulating] = useState(false);
  const [showVectors, setShowVectors] = useState(true);
  const [showInfo, setShowInfo] = useState(true);
  const [selectedWeight, setSelectedWeight] = useState(null);
  const [draggingWeight, setDraggingWeight] = useState(null);

  const elapsed = useRef(0);
  const lastTimeRef = useRef(null);
  const requestRef = useRef();

  // Keep the rising end and its load on screen, even at extreme settings.
  const METER_TO_PIXEL = Math.min(80, (WORLD_HEIGHT - FLOOR_Y_OFFSET - 66) /
    (seesawData.fulcrumHeight + Math.max(seesawData.leftArmLength, seesawData.rightArmLength)));

  const fulcrumPosition = {
    x: WORLD_WIDTH / 2,
    y:
      WORLD_HEIGHT - FLOOR_Y_OFFSET - seesawData.fulcrumHeight * METER_TO_PIXEL,
  };

  // --- PHYSICS ENGINE ---
  // Dragging can update the loads every frame. Keep the same clock alive.
  const inputs = useRef({ allWeights, damping, friction });
  useEffect(() => {
    inputs.current = { allWeights, damping, friction };
  }, [allWeights, damping, friction]);

  useEffect(() => {
    if (!isSimulating) return;
    const loop = (now) => {
      const previous = lastTimeRef.current;
      lastTimeRef.current = now;
      if (previous !== null) {
        const { allWeights, damping, friction } = inputs.current;
        const dt = Math.min(Math.max((now - previous) / 1000, 0), 0.05);
        elapsed.current += dt;
        setSeesawData((beam) => stepSeesaw(beam, allWeights, damping, friction, dt));
      }
      requestRef.current = requestAnimationFrame(loop);
    };
    lastTimeRef.current = null;
    requestRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(requestRef.current);
  }, [isSimulating]);

  // --- INTERACTION ---
  const handleMouseMove = useCallback(
    (pos) => {
      if (draggingWeight) {
        const newMeters = dragPosition(pos, seesawData, fulcrumPosition, METER_TO_PIXEL);

        setAllWeights((prev) =>
          prev.map((w) =>
            w.id === draggingWeight ? { ...w, position: newMeters } : w
          )
        );
      }
    },
    [draggingWeight, seesawData, fulcrumPosition, METER_TO_PIXEL]
  );

  const handleCanvasClick = useCallback(
    (pos) => {
      const active = allWeights.filter((w) => w.placed);
      for (let w of active) {
        const coords = getWeightCoords(
          w,
          seesawData,
          fulcrumPosition,
          METER_TO_PIXEL
        );
        const half = (30 + w.mass / 2) / 2;
        const centerX = coords.x - half * Math.sin(seesawData.angle);
        const centerY = coords.y - half * Math.cos(seesawData.angle);
        if (Math.hypot(pos.x - centerX, pos.y - centerY) <= Math.SQRT2 * half) {
          setSelectedWeight(w.id);
          setDraggingWeight(w.id);
          return;
        }
      }
      setSelectedWeight(null);
    },
    [allWeights, seesawData, fulcrumPosition, METER_TO_PIXEL]
  );

  useEffect(() => {
    const endDrag = () => setDraggingWeight(null);
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
    return () => {
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
    };
  }, []);

  const resetBeam = () => {
    setIsSimulating(false);
    elapsed.current = 0;
    setSeesawData((beam) => ({
      ...beam, angle: 0, angularVelocity: 0, angularAcceleration: 0,
    }));
  };

  useLiveControls("physics.mechanics.seesaw", {
    read: () => {
      const { fulcrumHeight, leftArmLength, rightArmLength, plankMass } = seesawData;
      const parameters = { fulcrumHeight, leftArmLength, rightArmLength, plankMass,
        damping, friction, showVectors, showInfo };
      for (const load of allWeights) {
        parameters[`weight${load.id}Position`] = load.position;
        parameters[`weight${load.id}Placed`] = load.placed;
      }
      return { running: isSimulating, elapsedSeconds: elapsed.current, parameters,
        weights: allWeights, beam: seesawData,
        physics: measureSeesaw(seesawData, allWeights, damping, friction) };
    },
    configure: (patch) => {
      const next = { ...seesawData };
      for (const key of ["fulcrumHeight", "leftArmLength", "rightArmLength", "plankMass"]) {
        if (key in patch) next[key] = patch[key];
      }
      const loads = allWeights.map((load) => {
        const requested = patch[`weight${load.id}Position`];
        const position = weightPosition(requested ?? load.position, next);
        if (requested !== undefined && position !== requested) {
          throw new Error("Weight outside the beam. Check arm lengths in metres.");
        }
        return { ...load, position, placed: patch[`weight${load.id}Placed`] ?? load.placed };
      });
      setSeesawData(constrainBeam(next));
      setAllWeights(loads);
      if ("damping" in patch) setDamping(patch.damping);
      if ("friction" in patch) setFriction(patch.friction);
      if ("showVectors" in patch) setShowVectors(patch.showVectors);
      if ("showInfo" in patch) setShowInfo(patch.showInfo);
    },
    play: () => setIsSimulating(true),
    pause: () => setIsSimulating(false),
    advance: (seconds) => {
      const beam = stepSeesaw(seesawData, allWeights, damping, friction, seconds);
      elapsed.current += seconds;
      setSeesawData(beam);
    },
    reset: resetBeam,
  });

  // --- RENDERER ---
  const handleRender = useCallback(
    (ctx) => {
      const groundY = WORLD_HEIGHT - FLOOR_Y_OFFSET;

      // 1. Draw Floor Line
      ctx.beginPath();
      ctx.strokeStyle = "#475569"; // Slate 600
      ctx.lineWidth = 2;
      ctx.moveTo(0, groundY);
      ctx.lineTo(WORLD_WIDTH, groundY);
      ctx.stroke();

      // Floor fill gradient for depth
      const floorGrad = ctx.createLinearGradient(0, groundY, 0, WORLD_HEIGHT);
      floorGrad.addColorStop(0, "rgba(71, 85, 105, 0.3)");
      floorGrad.addColorStop(1, "rgba(71, 85, 105, 0)");
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, groundY, WORLD_WIDTH, FLOOR_Y_OFFSET);

      // 2. Draw Fulcrum (Triangle)
      // It goes from floor UP to pivot point
      ctx.fillStyle = "#64748b";
      ctx.beginPath();
      ctx.moveTo(fulcrumPosition.x, fulcrumPosition.y); // Tip
      // Base width scales slightly with height to look stable
      const baseWidth = 40 + seesawData.fulcrumHeight * 10;
      ctx.lineTo(fulcrumPosition.x - baseWidth / 2, groundY); // Bottom Left
      ctx.lineTo(fulcrumPosition.x + baseWidth / 2, groundY); // Bottom Right
      ctx.closePath();
      ctx.fill();

      // 3. Draw Seesaw Plank
      ctx.save();
      ctx.translate(fulcrumPosition.x, fulcrumPosition.y);
      ctx.rotate(-seesawData.angle);

      const leftPx = seesawData.leftArmLength * METER_TO_PIXEL;
      const rightPx = seesawData.rightArmLength * METER_TO_PIXEL;
      const thickPx = seesawData.plankThickness * METER_TO_PIXEL;

      ctx.shadowBlur = 15;
      ctx.shadowColor = "rgba(139, 92, 246, 0.5)";
      ctx.fillStyle = "rgba(139, 92, 246, 0.3)";
      ctx.strokeStyle = "#8b5cf6";
      ctx.lineWidth = 2;

      ctx.beginPath();
      ctx.rect(-leftPx, -thickPx / 2, leftPx + rightPx, thickPx);
      ctx.fill();
      ctx.stroke();

      // Center pivot point
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (showVectors) {
        const cm = canvasPoint(plankCenter(seesawData), seesawData, fulcrumPosition, METER_TO_PIXEL);
        drawArrow(ctx, cm.x, cm.y, cm.x, cm.y + seesawData.plankMass * 2, "#c4b5fd",
          `Plank ${(seesawData.plankMass * GRAVITY).toFixed(0)} N`);
      }

      // 4. Draw Weights
      allWeights.forEach((w) => {
        if (!w.placed) return;
        const coords = getWeightCoords(
          w,
          seesawData,
          fulcrumPosition,
          METER_TO_PIXEL
        );
        const size = 30 + w.mass / 2;

        ctx.save();
        ctx.translate(coords.x, coords.y);
        ctx.rotate(-seesawData.angle);

        if (selectedWeight === w.id) {
          ctx.shadowColor = "white";
          ctx.shadowBlur = 20;
          ctx.strokeStyle = "white";
          ctx.lineWidth = 2;
        } else {
          ctx.shadowColor = w.color;
          ctx.shadowBlur = 10;
        }

        ctx.fillStyle = w.color;
        ctx.fillRect(-size / 2, -size, size, size);

        ctx.fillStyle = "rgba(0,0,0,0.7)";
        ctx.font = "bold 12px Arial";
        ctx.textAlign = "center";
        ctx.fillText(w.mass, 0, -size / 2 + 4);

        ctx.restore();

        if (showVectors) {
          const load = canvasPoint(w.position, seesawData, fulcrumPosition, METER_TO_PIXEL);
          drawArrow(
            ctx,
            load.x,
            load.y,
            load.x,
            load.y + w.mass * 2,
            w.color,
            `F=${(w.mass * GRAVITY).toFixed(0)}N`
          );
        }
      });

      if (showInfo) {
        const phys = measureSeesaw(seesawData, allWeights, damping, friction);
        drawStatsPanel(ctx, seesawData, phys);
      }
    },
    [
      seesawData,
      allWeights,
      selectedWeight,
      showVectors,
      showInfo,
      damping,
      friction,
      fulcrumPosition,
      METER_TO_PIXEL,
    ]
  );

  return (
    <div className="flex gap-6 flex-col md:flex-row h-full p-3 md:p-6 bg-slate-900 text-white font-sans overflow-y-auto md:overflow-hidden">
      <div className="h-[55dvh] min-h-[360px] shrink-0 md:h-auto md:min-h-0 md:flex-1 min-w-0 flex flex-col gap-2 md:gap-4 relative">
        {initialMcp.embeddedMcpApp && (
          <div className="rounded-lg border border-cyan-400/30 bg-slate-950/80 px-3 py-2 text-xs text-cyan-200">
            MCP configured · h={seesawData.fulcrumHeight}m · L={seesawData.leftArmLength}m · R={seesawData.rightArmLength}m · plank={seesawData.plankMass}kg
          </div>
        )}
        <ControlsBar
          isSimulating={isSimulating}
          onStart={() => setIsSimulating(true)}
          onPause={() => setIsSimulating(false)}
          onReset={resetBeam}
        />

        <div className="flex-1 min-h-0 rounded-2xl overflow-hidden shadow-2xl border border-white/10 bg-black/40 relative">
          <SimulationCanvas
            width={WORLD_WIDTH}
            height={WORLD_HEIGHT}
            onRender={handleRender}
            onClick={handleCanvasClick}
            onMouseMove={handleMouseMove}
          />
        </div>
      </div>

      <div className="w-full md:w-96 shrink-0 h-[55dvh] md:h-full">
        <SeesawControlPanel
          seesawData={seesawData}
          updateSeesawProperty={(k, v) => {
            const next = { ...seesawData, [k]: parseFloat(v) };
            setSeesawData(constrainBeam(next));
            if (k === "leftArmLength" || k === "rightArmLength") {
              setAllWeights((list) => list.map((w) => ({
                ...w, position: weightPosition(w.position, next),
              })));
            }
          }}
          weights={allWeights.filter((w) => w.placed)}
          updateWeightPosition={(id, pos) =>
            setAllWeights((p) =>
              p.map((w) =>
                w.id === id ? { ...w, position: weightPosition(parseFloat(pos), seesawData) } : w
              )
            )
          }
          availableWeights={allWeights}
          addWeight={(id) =>
            setAllWeights((p) =>
              p.map((w) =>
                w.id === id ? { ...w, placed: true, position: weightPosition(1.5, seesawData) } : w
              )
            )
          }
          removeWeight={(id) =>
            setAllWeights((p) =>
              p.map((w) => (w.id === id ? { ...w, placed: false } : w))
            )
          }
          selectedWeight={selectedWeight}
          setSelectedWeight={setSelectedWeight}
          showVectors={showVectors}
          setShowVectors={setShowVectors}
          showInfo={showInfo}
          setShowInfo={setShowInfo}
          damping={damping}
          setDamping={setDamping}
          friction={friction}
          setFriction={setFriction}
        />
      </div>
    </div>
  );
};

export default SeesawSimulator;

// ============================================================================
// --- INTERNAL HELPER FUNCTIONS ---
// ============================================================================

function getWeightCoords(weight, seesaw, fulcrum, scale) {
  return canvasPoint(weight.position, seesaw, fulcrum, scale, seesaw.plankThickness / 2);
}

function drawArrow(ctx, fromX, fromY, toX, toY, color, label) {
  const headlen = 10;
  const dx = toX - fromX;
  const dy = toY - fromY;
  const angle = Math.atan2(dy, dx);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;

  ctx.beginPath();
  ctx.moveTo(fromX, fromY);
  ctx.lineTo(toX, toY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(
    toX - headlen * Math.cos(angle - Math.PI / 6),
    toY - headlen * Math.sin(angle - Math.PI / 6)
  );
  ctx.lineTo(
    toX - headlen * Math.cos(angle + Math.PI / 6),
    toY - headlen * Math.sin(angle + Math.PI / 6)
  );
  ctx.fill();

  if (label) {
    ctx.font = "10px monospace";
    ctx.fillText(label, toX + 10, toY);
  }
  ctx.restore();
}

function drawStatsPanel(ctx, seesaw, physics) {
  const x = 20;
  const y = 20;
  const w = 240;
  const h = 200;

  ctx.save();
  ctx.fillStyle = "rgba(15, 23, 42, 0.6)";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#e2e8f0";
  ctx.font = "bold 14px sans-serif";
  ctx.fillText("Seesaw Information", x + 15, y + 25);

  ctx.beginPath();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.2)";
  ctx.moveTo(x + 15, y + 35);
  ctx.lineTo(x + w - 15, y + 35);
  ctx.stroke();

  const lines = [
    {
      label: "Angle (+ CCW)",
      val: `${(seesaw.angle * (180 / Math.PI)).toFixed(1)}°`,
      color: "#fbbf24",
    },
    {
      label: "Pivot Height",
      val: `${seesaw.fulcrumHeight.toFixed(2)} m`,
      color: "#A3E635",
    },
    {
      label: "Net Torque",
      val: `${physics.netTorque.toFixed(1)} N⋅m`,
      color: Math.abs(physics.netTorque) < 5 ? "#4ade80" : "#f87171",
    },
    {
      label: "Left Torque",
      val: `${physics.leftTorque.toFixed(1)} N⋅m`,
      color: "#94a3b8",
    },
    {
      label: "Right Torque",
      val: `${physics.rightTorque.toFixed(1)} N⋅m`,
      color: "#94a3b8",
    },
    {
      label: "Inertia at pivot",
      val: `${physics.totalInertia.toFixed(2)} kg·m²`,
      color: "#94a3b8",
    },
    {
      label: "Angular Vel",
      val: `${seesaw.angularVelocity.toFixed(2)} rad/s`,
      color: "#60a5fa",
    },
  ];

  ctx.font = "12px monospace";
  let curY = y + 55;
  lines.forEach((line) => {
    ctx.fillStyle = "#94a3b8";
    ctx.textAlign = "left";
    ctx.fillText(line.label, x + 15, curY);

    ctx.fillStyle = line.color || "white";
    ctx.textAlign = "right";
    ctx.fillText(line.val, x + w - 15, curY);

    curY += 18;
  });
  ctx.restore();
}
