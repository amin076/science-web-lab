import { useLiveControls } from "@/platform/control/useLiveControls.js";
// src/simulations/subjects/physics/mechanics/projectile-motion/ProjectileMotion.jsx
import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import { Box, Paper, Typography } from "@mui/material";
import MouseIcon from "@mui/icons-material/Mouse";

// Components
import ControlPanel from "./ControlPanel";
import GraphSection from "./SimulationGraphs";

// Modules
import { calculatePhysicsStep } from "./physics";
import * as Draw from "./drawing";
import { useCamera } from "./useCamera";
import { readEmbeddedMcpParameters } from "@/platform/agent";

// --- CONSTANTS ---
const INITIAL_OBJECTS = [
  {
    id: "ball",
    type: "ball",
    x: 0,
    y: 20,
    vx: 20,
    vy: 20,
    ax: 0,
    ay: 0,
    radius: 0.6,
    width: 1.2,
    height: 1.2,
    color: "#00F0FF",
    mass: 5,
    active: true,
    stopped: false,
  },
  {
    id: "car",
    type: "car",
    x: 0,
    y: 0,
    vx: 20,
    vy: 0,
    ax: 3,
    ay: 0,
    width: 4.8,
    height: 1.2,
    color: "#FF2E63",
    mass: 1000,
    active: false,
    stopped: false,
  },
  {
    id: "plane",
    type: "plane",
    x: 0,
    y: 60,
    vx: 20,
    vy: 0,
    ax: 0,
    ay: 0,
    width: 10,
    height: 3,
    color: "#ecf0f1",
    mass: 2000,
    active: false,
    stopped: false,
  },
  {
    id: "parcel",
    type: "parcel",
    x: 0,
    y: 60,
    vx: 20,
    vy: 0,
    radius: 0.8,
    width: 1.6,
    height: 1.6,
    color: "#d35400",
    mass: 10,
    active: false,
    stopped: false,
    attached: true,
  },
];

const MotionSimulator = () => {
  const [canvasEl, setCanvasEl] = useState(null);
  const containerRef = useRef(null);
  const initialMcpRef = useRef(null);

  if (!initialMcpRef.current) {
    initialMcpRef.current = readEmbeddedMcpParameters(
      "physics.mechanics.projectile",
      {
        gravity: 9.8,
        airResistance: 0,
        selectedObject: "ball",
        x: 0,
        y: 20,
        vx: 20,
        vy: 20,
      },
    );
  }

  const initialMcp = initialMcpRef.current;
  const requestRef = useRef(null);
  const lastTimeRef = useRef(null);
  const timeElapsedRef = useRef(0);
  const visualTrailRef = useRef([]);

  // Calculate initial world bounds to fit all objects for camera initialization
  const initialWorldBounds = useMemo(() => {
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;

    INITIAL_OBJECTS.forEach((obj) => {
      const halfW = (obj.width || 0) / 2;
      minX = Math.min(minX, obj.x - halfW);
      maxX = Math.max(maxX, obj.x + halfW);
      minY = Math.min(minY, obj.y);
      maxY = Math.max(
        maxY,
        obj.y + (obj.type === "car" ? obj.height : obj.height || obj.radius * 2)
      );
    });

    const padding = 20;
    return {
      minX: minX - padding,
      maxX: maxX + padding,
      minY: Math.max(0, minY - padding),
      maxY: maxY + padding,
    };
  }, []);

  // CAMERA INIT
  const viewRef = useCamera(canvasEl, initialWorldBounds, 60);

  // STATE
  const [gravity, setGravity] = useState(initialMcp.values.gravity);
  const [airResistance, setAirResistance] = useState(initialMcp.values.airResistance);
  const [isSimulating, setIsSimulating] = useState(false);
  const [selectedObject, setSelectedObject] = useState(initialMcp.values.selectedObject);

  const [showTrails, setShowTrails] = useState(true);
  const [showInfo, setShowInfo] = useState(true);
  const [vectorMode, setVectorMode] = useState({ x: false, y: false, v: true });
  const [history, setHistory] = useState([]);
  const [objects, setObjects] = useState(() => {
    const provided = new Set(initialMcp.providedKeys);
    const configuredPlane = INITIAL_OBJECTS.find((object) => object.id === "plane");
    return INITIAL_OBJECTS.map((object) => {
      const isSelected = object.id === initialMcp.values.selectedObject;
      if (!isSelected) return {...object, active: false};

      const next = {...object, active: true};
      for (const key of ["x", "y", "vx", "vy"]) {
        if (provided.has(key)) next[key] = initialMcp.values[key];
      }
      return next;
    }).map((object, _, configuredObjects) => {
      // MCP changes to either partner must not desynchronise the attached pair.
      if (object.id !== "parcel" && object.id !== "plane") return object;
      const chosen = configuredObjects.find((item) => item.id === initialMcp.values.selectedObject);
      const pairX = chosen && (chosen.id === "plane" || chosen.id === "parcel") ? chosen.x : configuredPlane.x;
      const pairVx = chosen && (chosen.id === "plane" || chosen.id === "parcel") ? chosen.vx : configuredPlane.vx;
      return { ...object, x: pairX, vx: pairVx };
    });
  });

  // Sync active state
  useEffect(() => {
    setObjects((prev) =>
      prev.map((o) => ({ ...o, active: o.id === selectedObject }))
    );
  }, [selectedObject]);

  // --- PHYSICS ENGINE ---
  const updatePhysics = useCallback(() => {
    const currentTime = Date.now();
    let dt = (currentTime - lastTimeRef.current) / 1000;
    lastTimeRef.current = currentTime;
    if (dt > 0.1) dt = 0.1;

    timeElapsedRef.current += dt;

    setObjects((prevObjects) => {
      const { updatedObjects, newTrails, limitReached } = calculatePhysicsStep(
        prevObjects,
        dt,
        gravity,
        airResistance
      );

      if (newTrails.length > 0 && isSimulating) {
        visualTrailRef.current.push(...newTrails);
      }

      if (limitReached && isSimulating) {
        setIsSimulating(false);
      }

      return updatedObjects;
    });
  }, [gravity, airResistance, isSimulating]);

  // --- DATA RECORDING ---
  useEffect(() => {
    if (!isSimulating) return;
    const interval = setInterval(() => {
      setObjects((currentObjs) => {
        const ball = currentObjs.find((o) => o.id === "ball");
        const car = currentObjs.find((o) => o.id === "car");
        const plane = currentObjs.find((o) => o.id === "plane");
        const parcel = currentObjs.find((o) => o.id === "parcel");
        const t = timeElapsedRef.current;

        // UPDATED LOGIC: If an object stops, send NULL to chart.
        // This causes the chart line to break/stop at that moment.
        const getStats = (obj) => {
          if (!obj)
            return {
              x: null,
              y: null,
              vx: null,
              vy: null,
              KE: null,
              PE: null,
              ME: null,
            };

          if (obj.stopped) {
            return {
              x: null,
              y: null,
              vx: null,
              vy: null,
              KE: null,
              PE: null,
              ME: null,
            };
          }

          const v2 = obj.vx * obj.vx + obj.vy * obj.vy;
          const KE = 0.5 * obj.mass * v2;
          const PE = obj.mass * gravity * Math.max(0, obj.y);

          return {
            x: obj.x,
            y: obj.y,
            vx: obj.vx,
            vy: obj.vy,
            KE,
            PE,
            ME: KE + PE,
          };
        };

        const b = getStats(ball);
        const p = getStats(plane);
        const pc = getStats(parcel);

        const carData = car.stopped
          ? { car_x: null, car_vx: null }
          : { car_x: car.x, car_vx: car.vx };

        setHistory((prev) => {
          if (prev.length > 800) return prev;
          return [
            ...prev,
            {
              time: t,
              ball_x: b.x,
              ball_y: b.y,
              ball_vx: b.vx,
              ball_vy: b.vy,
              ball_KE: b.KE,
              ball_PE: b.PE,
              ball_ME: b.ME,
              plane_x: p.x,
              plane_y: p.y,
              plane_vx: p.vx,
              plane_vy: p.vy,
              plane_KE: p.KE,
              plane_PE: p.PE,
              plane_ME: p.ME,
              parcel_x: pc.x,
              parcel_y: pc.y,
              parcel_vx: pc.vx,
              parcel_vy: pc.vy,
              parcel_KE: pc.KE,
              parcel_PE: pc.PE,
              parcel_ME: pc.ME,
              ...carData,
            },
          ];
        });

        return currentObjs;
      });
    }, 100);
    return () => clearInterval(interval);
  }, [isSimulating, gravity]);

  // --- ANIMATION LOOP ---
  const animate = useCallback(() => {
    if (isSimulating) updatePhysics();
    else lastTimeRef.current = Date.now();

    if (canvasEl && containerRef.current) {
      const ctx = canvasEl.getContext("2d");
      const { width, height } = containerRef.current.getBoundingClientRect();

      const pixelWidth = Math.max(1, Math.round(width));
      const pixelHeight = Math.max(1, Math.round(height));
      if (canvasEl.width !== pixelWidth || canvasEl.height !== pixelHeight) {
        canvasEl.width = pixelWidth;
        canvasEl.height = pixelHeight;
      }

      const view = viewRef.current;

      Draw.drawEnvironment(ctx, view, width, height);

      if (showTrails) {
        const ballTrails = visualTrailRef.current.filter(
          (t) => t.id === "ball"
        );
        const parcelTrails = visualTrailRef.current.filter(
          (t) => t.id === "parcel"
        );
        if (ballTrails.length > 0)
          Draw.drawTrajectory(ctx, ballTrails, view, height);
        if (parcelTrails.length > 0)
          Draw.drawTrajectory(ctx, parcelTrails, view, height);
      }

      objects.forEach((obj) => {
        Draw.drawObject(ctx, obj, view, height, vectorMode);
        if (showInfo) {
          if (
            obj.id === selectedObject ||
            (obj.id === "parcel" && !obj.attached)
          ) {
            Draw.drawModernHUD(ctx, obj, view, height, gravity);
          }
        }
      });
    }
    requestRef.current = requestAnimationFrame(animate);
  }, [
    isSimulating,
    updatePhysics,
    objects,
    showInfo,
    vectorMode,
    showTrails,
    canvasEl,
    viewRef,
    gravity,
    selectedObject,
  ]);

  useEffect(() => {
    requestRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(requestRef.current);
  }, [animate]);

  // HANDLERS
  const handleReset = () => {
    setIsSimulating(false);
    timeElapsedRef.current = 0;
    setHistory([]);
    visualTrailRef.current = [];
    setObjects(
      INITIAL_OBJECTS.map((obj) =>
        obj.id === "ball" ? { ...obj, active: true } : { ...obj, active: false }
      )
    );
    setSelectedObject("ball");
    if (viewRef.current.resetView) viewRef.current.resetView();
  };

  const handleDropParcel = () => {
    setObjects((prev) => {
      const plane = prev.find((o) => o.id === "plane");
      return prev.map((o) => {
        if (o.id === "parcel" && o.attached) {
          return { ...o, x: plane?.x ?? o.x, vx: plane?.vx ?? o.vx, y: (plane?.y ?? o.y) - 2, vy: 0, attached: false };
        }
        return o;
      });
    });
    if (!isSimulating) setIsSimulating(true);
  };

  const updateObjectProperty = (prop, val) => {
    const value = Number(val);
    setObjects((prev) => {
      const isLinkedSetting = (prop === "x" || prop === "vx") && (selectedObject === "plane" || selectedObject === "parcel");
      const parcelAttached = prev.some((o) => o.id === "parcel" && o.attached);
      return prev.map((o) => {
        if (o.id === selectedObject) return { ...o, [prop]: value };
        if (isLinkedSetting && parcelAttached && (o.id === "plane" || o.id === "parcel")) return { ...o, [prop]: value };
        return o;
      });
    });
  };

  const currentObject = useMemo(
    () => objects.find((o) => o.id === selectedObject),
    [objects, selectedObject]
  );

  useLiveControls("physics.mechanics.projectile", {
    read: () => {
      const { x, y, vx, vy, ax } = currentObject;
      const parcel = objects.find((o) => o.id === "parcel");
      return { running: isSimulating, elapsedSeconds: timeElapsedRef.current,
        parameters: { selectedObject, gravity, airResistance, x, y, vx, vy, ax,
          parcelAttached: parcel.attached, showTrails, showInfo },
        objects: objects.map(({ id, mass, x, y, vx, vy, stopped }) => ({ id, mass, x, y, vx, vy, stopped })) };
    },
    configure: (patch) => {
      const target = patch.selectedObject ?? selectedObject;
      const updates = Object.fromEntries(["x", "y", "vx", "vy", "ax"]
        .filter((key) => key in patch).map((key) => [key, patch[key]]));
      if ("ax" in patch && target !== "plane" && target !== "car") {
        throw new Error("Only the plane and car accept horizontal acceleration");
      }
      const plane = objects.find((o) => o.id === "plane");
      const parcel = objects.find((o) => o.id === "parcel");
      const attached = patch.parcelAttached ?? parcel.attached;
      if (attached && target === "parcel" && ("vy" in patch || "y" in patch)) {
        throw new Error("Detach the parcel before setting vertical position or speed");
      }
      const nextPlane = { ...plane };
      if (target === "plane") Object.assign(nextPlane, updates);
      if (attached && target === "parcel") {
        nextPlane.x = patch.x ?? plane.x;
        nextPlane.vx = patch.vx ?? plane.vx;
      }
      if ((target === "plane" || (attached && target === "parcel")) &&
          Object.keys(updates).length) nextPlane.stopped = false;
      const next = objects.map((obj) => {
        let item = { ...(obj.id === "plane" ? nextPlane : obj), active: obj.id === target };
        if (obj.id === "parcel") {
          if (attached || parcel.attached) {
            item = { ...item, x: nextPlane.x, y: nextPlane.y - 2, vx: nextPlane.vx, vy: 0, stopped: false };
          }
          item.attached = attached;
        }
        if (item.active && Object.keys(updates).length) Object.assign(item, updates, { stopped: false });
        return item;
      });
      setObjects(next);
      setSelectedObject(target);
      if ("gravity" in patch) setGravity(patch.gravity);
      if ("airResistance" in patch) setAirResistance(patch.airResistance);
      if ("showTrails" in patch) setShowTrails(patch.showTrails);
      if ("showInfo" in patch) setShowInfo(patch.showInfo);
    },
    advance: seconds => {
      let next=objects;
      const n=Math.ceil(seconds*120),dt=seconds/n;
      for(let i=0;i<n;i++){
        const step=calculatePhysicsStep(next,dt,gravity,airResistance);
        next=step.updatedObjects;
        timeElapsedRef.current+=dt;
        visualTrailRef.current.push(...step.newTrails);
        if(step.limitReached)break;
      }
      setObjects(next);
    },
    play: () => { lastTimeRef.current = Date.now(); setIsSimulating(true); },
    pause: () => setIsSimulating(false),
    reset: handleReset,
  });

  return (
    <Box
      sx={{
        width: "100%",
        height: "100dvh",
        maxHeight: "100dvh",
        minHeight: 0,
        bgcolor: "#0f1115",
        overflowX: "hidden",
        overflowY: "auto",
        overscrollBehaviorY: "contain",
        WebkitOverflowScrolling: "touch",
        touchAction: "pan-y",
        "&::-webkit-scrollbar": { width: "10px" },
        "&::-webkit-scrollbar-track": { background: "#0f1115" },
        "&::-webkit-scrollbar-thumb": {
          background: "#333",
          borderRadius: "5px",
        },
      }}
    >
      <Box
        sx={{ display: "flex", flexDirection: initialMcp.embeddedMcpApp ? "column" : { xs: "column", lg: "row" }, height: initialMcp.embeddedMcpApp ? "auto" : { xs: "auto", lg: "min(92dvh, 960px)" }, minHeight: 0, p: 1, gap: 2, alignItems: "stretch" }}
      >
        {/* CANVAS AREA - Sharp Corners */}
        <Box
          ref={containerRef}
          sx={{
            flex: initialMcp.embeddedMcpApp ? "0 0 auto" : { xs: "none", lg: 1 },
            minWidth: 0,
            width: "100%",
            height: initialMcp.embeddedMcpApp ? "clamp(300px, 52dvh, 560px)" : { xs: "clamp(340px, 62dvh, 640px)", lg: "100%" },
            position: "relative",
            borderRadius: 3,
            overflow: "hidden",
            border: "1px solid rgba(255,255,255,0.05)",
            boxShadow: "0 18px 48px rgba(0,0,0,.26)",
            bgcolor: "#102a43",
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <canvas
            ref={setCanvasEl}
            style={{
              display: "block",
              cursor: "crosshair",
              width: "100%",
              height: "100%",
              touchAction: "pan-y",
            }}
          />

          {initialMcp.embeddedMcpApp && (
            <Box
              sx={{
                position: "absolute",
                top: 12,
                left: 12,
                right: "auto",
                maxWidth: "calc(100% - 24px)",
                overflowWrap: "anywhere",
                zIndex: 5,
                px: 1.5,
                py: 1,
                borderRadius: 2,
                border: "1px solid rgba(34,211,238,.35)",
                bgcolor: "rgba(2,6,23,.48)",
                backdropFilter: "blur(8px)",
                color: "#a5f3fc",
                fontSize: 12,
                fontFamily: "monospace",
              }}
            >
              MCP configured · g={gravity} · drag={airResistance} · object={selectedObject}
            </Box>
          )}

          {/* HINT OVERLAY only */}
          <Box
            sx={{
              position: "absolute",
              bottom: 20,
              left: 20,
              display: "flex",
              alignItems: "center",
              gap: 1,
              opacity: 0.6,
              color: "white",
              pointerEvents: "none",
            }}
          >
            <MouseIcon sx={{ fontSize: 18 }} />
            <Typography
              variant="caption"
              sx={{ fontSize: 11, fontWeight: 600, letterSpacing: 0.5 }}
            >
              SCROLL TO ZOOM • DRAG TO PAN
            </Typography>
          </Box>
        </Box>

        {/* SIDEBAR PANEL */}
        <Box sx={{ width: initialMcp.embeddedMcpApp ? "100%" : { xs: "100%", lg: 350 }, maxWidth: "100%", height: initialMcp.embeddedMcpApp ? "auto" : { xs: "auto", lg: "100%" }, minWidth: 0, flexShrink: 0, display: "block" }}>
          <ControlPanel
            stacked={initialMcp.embeddedMcpApp}
            // Control Props
            isSimulating={isSimulating}
            onToggleSim={() => setIsSimulating(!isSimulating)}
            onReset={handleReset}
            onDrop={handleDropParcel}
            time={timeElapsedRef.current}
            // State Props
            currentObject={currentObject}
            objects={objects}
            setActiveObject={setSelectedObject}
            updateObjectProperty={updateObjectProperty}
            gravity={gravity}
            setGravity={setGravity}
            airResistance={airResistance}
            setAirResistance={setAirResistance}
            showTrails={showTrails}
            setShowTrails={setShowTrails}
            showInfo={showInfo}
            setShowInfo={setShowInfo}
            vectorMode={vectorMode}
            setVectorMode={setVectorMode}
          />
        </Box>
      </Box>

      {/* GRAPH SECTION */}
      <Box sx={{ minHeight: { xs: "auto", lg: "60vh" }, p: { xs: 1, sm: 3 }, bgcolor: "#0f1115" }}>
        <GraphSection data={history} onClear={() => setHistory([])} />
      </Box>
    </Box>
  );
};

export default MotionSimulator;