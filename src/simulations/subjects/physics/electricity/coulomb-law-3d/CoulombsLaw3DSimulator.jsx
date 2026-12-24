import {properties as schema} from "../../../../../../functions/control/coulombParameters.mjs";
import {useRemoteSimulationSession} from "@/platform/control/useRemoteSimulationSession.js";
import {publishCameraSnapshot,clearCameraSnapshot} from "@/platform/agent/cameraSessionBus.js";
// src/components/features/electricity/CoulombsLaw3DSimulator.jsx
import React, { useRef, useLayoutEffect, useMemo, useState, useEffect } from "react";
import { readEmbeddedMcpParameters } from "@/platform/agent";
import { createSafeToolExecutor, registerWebMcpTools, getDocumentModelContext } from "@/webmcp/registerWebMcpTools.js";
import ThreeDCanvas from "@/components/shared/ThreeDCanvas";
import {
  Sphere,
  Line,
  GizmoHelper,
  GizmoViewport,
} from "@react-three/drei";
import * as THREE from "three";
import CoulombsLawControls from "./components/CoulombsLawControls";
import { useElectromagnetism } from "./hooks/useElectromagnetism";

// A local canvas-backed sprite keeps the entire scene usable when an
// embedded browser disallows external font downloads. It stays in WebGL
// for canvas capture and faces the viewer during camera rotation.
function ChargeLabel({ value, offset }) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 96;
    const ctx = canvas.getContext("2d");
    ctx.font = "bold 58px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#070d1e";
    ctx.fillStyle = "white";
    const text = Number(value.toPrecision(5)) + " µC";
    ctx.strokeText(text, 192, 48, 366);
    ctx.fillText(text, 192, 48, 366);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  }, [value]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <sprite position={[0, offset, 0]} scale={[2.8, 0.7, 1]}>
      <spriteMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </sprite>
  );
}

// --- COMPONENT: 3D ELECTRIC FIELD (Arrows on Grid) ---
const ElectricField3D = ({ q1, q2, pos1, pos2 }) => {
  const groupRef = useRef();

  // Create a pool of ArrowHelpers to reuse (Performance optimization)
  // Grid: 9x9x9 = ~700 arrows
  const arrowPool = useMemo(() => {
    const pool = [];
    const count = 750;
    for (let i = 0; i < count; i++) {
      // Default arrow
      pool.push(
        new THREE.ArrowHelper(
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3(0, 0, 0),
          0,
          0x00ffff
        )
      );
    }
    return pool;
  }, []);

  useLayoutEffect(() => {
    if (!groupRef.current) return;
    const group = groupRef.current;

    // Clear previous frame
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }

    let arrowIdx = 0;
    const range = 8;
    const step = 2; // Grid density

    for (let x = -range; x <= range; x += step) {
      for (let y = -range; y <= range; y += step) {
        for (let z = -range; z <= range; z += step) {
          if (arrowIdx >= arrowPool.length) break;

          const P = new THREE.Vector3(x, y, z);

          // Vector to Q1
          const r1Vec = new THREE.Vector3(x - pos1.x, y - pos1.y, z - pos1.z);
          const r1 = r1Vec.length();

          // Vector to Q2
          const r2Vec = new THREE.Vector3(x - pos2.x, y - pos2.y, z - pos2.z);
          const r2 = r2Vec.length();

          // Skip if inside sphere
          if (r1 < 0.8 || r2 < 0.8) continue;

          // Calculate Field E
          const E = new THREE.Vector3(0, 0, 0);
          E.add(r1Vec.normalize().multiplyScalar(q1 / (r1 * r1)));
          E.add(r2Vec.normalize().multiplyScalar(q2 / (r2 * r2)));

          const mag = E.length();
          if (mag < 0.01) continue;

          // --- SCALING LOGIC (Matches 2D) ---
          // Use power law to exaggerate strong fields while keeping weak ones visible
          const scaleFactor = Math.pow(mag, 0.4);
          const length = Math.min(Math.max(scaleFactor * 0.8, 0.4), 2.5); // Min 0.4 units, Max 2.5 units

          // Opacity/Color logic
          // Three.js ArrowHelper doesn't support alpha easily on the fly without material cloning
          // So we stick to a solid color but scale size

          const arrow = arrowPool[arrowIdx];
          arrow.position.copy(P);
          arrow.setDirection(E.normalize());
          arrow.setLength(length, length * 0.25, length * 0.1); // Length, HeadLen, HeadWidth

          group.add(arrow);
          arrowIdx++;
        }
      }
    }
  }, [q1, q2, pos1, pos2, arrowPool]);

  return <group ref={groupRef} />;
};

// --- COMPONENT: 3D FLUX LINES ---
const FluxLines3D = ({ q1, q2, pos1, pos2 }) => {
  const lines = useMemo(() => {
    const computedLines = [];
    const sphereRad = 0.5;

    const generateLine = (startPos, sign) => {
      const points = [];
      let curr = startPos.clone();
      points.push(curr.clone());

      let steps = 0;
      const maxSteps = 200; // Limit line length

      while (steps < maxSteps) {
        const r1Vec = new THREE.Vector3().subVectors(
          curr,
          new THREE.Vector3(pos1.x, pos1.y, pos1.z)
        );
        const r1 = r1Vec.length();
        const r2Vec = new THREE.Vector3().subVectors(
          curr,
          new THREE.Vector3(pos2.x, pos2.y, pos2.z)
        );
        const r2 = r2Vec.length();

        if (r1 < sphereRad * 0.9 || r2 < sphereRad * 0.9) break;

        const E = new THREE.Vector3(0, 0, 0);
        E.add(r1Vec.normalize().multiplyScalar(q1 / (r1 * r1)));
        E.add(r2Vec.normalize().multiplyScalar(q2 / (r2 * r2)));

        const mag = E.length();
        if (mag === 0) break;

        // Adaptive step size? Fixed is safer for React
        const dir = E.normalize().multiplyScalar(sign * 0.15);
        curr.add(dir);
        points.push(curr.clone());

        if (curr.length() > 20) break;
        steps++;
      }
      return points;
    };

    // Seeds around Q1
    const count = 12;
    for (let i = 0; i < count; i++) {
      for (let j = 0; j < count / 2; j++) {
        const theta = (i / count) * Math.PI * 2;
        const phi = (j / (count / 2)) * Math.PI;

        const x = Math.sin(phi) * Math.cos(theta);
        const y = Math.sin(phi) * Math.sin(theta);
        const z = Math.cos(phi);

        const start = new THREE.Vector3(x, y, z)
          .multiplyScalar(sphereRad * 1.1)
          .add(new THREE.Vector3(pos1.x, pos1.y, pos1.z));
        if (q1 !== 0) computedLines.push(generateLine(start, q1 > 0 ? 1 : -1));
      }
    }
    // Seeds around Q2
    for (let i = 0; i < count; i++) {
      for (let j = 0; j < count / 2; j++) {
        const theta = (i / count) * Math.PI * 2;
        const phi = (j / (count / 2)) * Math.PI;
        const x = Math.sin(phi) * Math.cos(theta);
        const y = Math.sin(phi) * Math.sin(theta);
        const z = Math.cos(phi);
        const start = new THREE.Vector3(x, y, z)
          .multiplyScalar(sphereRad * 1.1)
          .add(new THREE.Vector3(pos2.x, pos2.y, pos2.z));
        if (q2 !== 0) computedLines.push(generateLine(start, q2 > 0 ? 1 : -1));
      }
    }

    return computedLines.filter(points => points.length > 1);
  }, [q1, q2, pos1, pos2]);

  return (
    <>
      {lines.map((points, i) => (
        <Line
          key={i}
          points={points}
          color="#FFB74D"
          lineWidth={1}
          transparent
          opacity={0.5}
        />
      ))}
    </>
  );
};

// --- COMPONENT: FORCE ARROWS (On the Spheres) ---
const ForceArrows = ({ pos1, pos2, force }) => {
  const arrow1Ref = useRef();
  const arrow2Ref = useRef();

  useLayoutEffect(() => {
    if (!arrow1Ref.current || !arrow2Ref.current) return;
    const v1 = new THREE.Vector3(pos1.x, pos1.y, pos1.z);
    const v2 = new THREE.Vector3(pos2.x, pos2.y, pos2.z);

    const dir1to2 = new THREE.Vector3().subVectors(v2, v1).normalize();
    const dir2to1 = new THREE.Vector3().subVectors(v1, v2).normalize();

    const isRepulsive = force.direction === "repulsive";
    const dirArrow1 = isRepulsive ? dir2to1 : dir1to2;
    const dirArrow2 = isRepulsive ? dir1to2 : dir2to1;

    // Direction cues, not to scale. At close separation even short inward
    // arrows cross or disappear inside the spheres. Place the incoming tips
    // just outside the surfaces instead, with the same force directions.
    const gap = v1.distanceTo(v2);
    const outside = !isRepulsive && gap < 3;
    const length = isRepulsive || outside ? 2.2 : Math.min(2.2, 0.45 * gap);
    const originOffset = outside ? -(length + 0.58) : 0;
    const color = isRepulsive ? 0xff6b6b : 0x4ecdc4;

    arrow1Ref.current.position.copy(v1).addScaledVector(dirArrow1,originOffset);
    arrow1Ref.current.setDirection(dirArrow1);
    arrow1Ref.current.setLength(length, length * 0.3, length * 0.15);
    arrow1Ref.current.setColor(color);

    arrow2Ref.current.position.copy(v2).addScaledVector(dirArrow2,originOffset);
    arrow2Ref.current.setDirection(dirArrow2);
    arrow2Ref.current.setLength(length, length * 0.3, length * 0.15);
    arrow2Ref.current.setColor(color);
  }, [pos1, pos2, force]);

  return (
    <>
      <arrowHelper
        ref={arrow1Ref}
        args={[
          new THREE.Vector3(1, 0, 0),
          new THREE.Vector3(0, 0, 0),
          1,
          0xffffff,
        ]}
      />
      <arrowHelper
        ref={arrow2Ref}
        args={[
          new THREE.Vector3(1, 0, 0),
          new THREE.Vector3(0, 0, 0),
          1,
          0xffffff,
        ]}
      />
    </>
  );
};

const CoulombsLaw3DSimulator = () => {
  const {
    q1,
    setQ1,
    q2,
    setQ2,
    pos1,
    updatePos1,
    pos2,
    updatePos2,
    k,
    setK,
    force,
    distance,
    isSimulating,
    startSimulation,
    pauseSimulation,
    resetSimulation,
    showField,
    setShowField,
    showFlux,
    setShowFlux,
  } = useElectromagnetism();

  const [revision,setRevision]=useState(null);
  const remote=useRemoteSimulationSession(snapshot=>{
    if(snapshot.simulationId!=="physics.electricity.coulomb-law-3d" || !snapshot.parameters ||
       typeof snapshot.parameters.q1!=="number") throw new Error("Incompatible electrostatics session");
    const p=snapshot.parameters;
    pauseSimulation();
    setQ1(p.q1);setQ2(p.q2);setShowField(p.showField);setShowFlux(p.showFlux);
    for(const axis of ["x","y","z"]){
      updatePos1(axis,p[axis+"1"]);updatePos2(axis,p[axis+"2"]);
    }
    publishCameraSnapshot(snapshot);
    setRevision(snapshot.revision);
  });
  useEffect(()=>()=>clearCameraSnapshot(),[]);
  const initialMcp = useMemo(
    () => readEmbeddedMcpParameters("physics.electricity.coulomb-law-3d", {}),
    [],
  );
  const liveRef = useRef({});
  liveRef.current = { q1, q2, pos1, pos2, k, force, distance, isSimulating, showField, showFlux };
  const operationsRef = useRef({});
  operationsRef.current = {
    setQ1, setQ2, updatePos1, updatePos2, setK, setShowField, setShowFlux,
    startSimulation, pauseSimulation, resetSimulation,
  };

  useEffect(() => {
    const controller = new AbortController();
    const configure = (values) => {
      if (!values || typeof values !== "object" || Array.isArray(values)) {
        throw new Error("Expected Coulomb 3D configuration object.");
      }
      for (const [key, value] of Object.entries(values)) {
        const rule = schema[key];
        if (!rule || typeof value !== rule.type ||
            (rule.type === "number" && (!Number.isFinite(value) || value < rule.minimum || value > rule.maximum))) {
          throw new Error("Invalid Coulomb 3D parameter: " + key);
        }
      }
      if (liveRef.current.isSimulating && Object.keys(values).some((key) => !["showField","showFlux"].includes(key))) {
        throw new Error("Pause the simulation before changing charges or positions.");
      }
      const setters = operationsRef.current;
      for (const [key, value] of Object.entries(values)) {
        if (key === "q1") setters.setQ1(value);
        else if (key === "q2") setters.setQ2(value);
        else if (key === "showField") setters.setShowField(value);
        else if (key === "showFlux") setters.setShowFlux(value);
        else if (key.length === 2 && key[1] === "1") setters.updatePos1(key[0], value);
        else if (key.length === 2 && key[1] === "2") setters.updatePos2(key[0], value);
      }
      return { accepted: values };
    };
    // Initial MCP values are applied to the same hook as manual input.
    if (!remote.requested && Object.keys(initialMcp.values).length) configure(initialMcp.values);
    const empty = { type: "object", properties: {}, additionalProperties: false };
    const tools = [
      {
        name: "esbiko_coulomb3d_get_state",
        description: "Read charge positions and force.newtons (N). force.magnitude is in mN. No finite result at coincidence.",
        inputSchema: empty,
        annotations: { readOnlyHint: true },
        execute: createSafeToolExecutor("coulomb3d_get_state", async () => {
          const s = liveRef.current;
          return { simulationId: "physics.electricity.coulomb-law-3d", running: s.isSimulating,
            q1: s.q1, q2: s.q2, pos1: s.pos1, pos2: s.pos2, k: s.k,
            showField: s.showField, showFlux: s.showFlux, force: s.force, distance: s.distance,
            units: {q1:"µC", q2:"µC", distance:"m", "force.newtons":"N", "force.magnitude":"mN", k:"10^9 N m²/C²"} };
        }),
      },
      {
        name: "esbiko_coulomb3d_configure",
        description: "Configure the real 3D electric charges, positions, vector field and flux controls.",
        inputSchema: { type: "object", properties: schema, additionalProperties: false },
        execute: createSafeToolExecutor("coulomb3d_configure", async (values) => configure(values)),
      },
      {
        name: "esbiko_coulomb3d_set_playback",
        description: "Start or pause the 3D electric interaction.",
        inputSchema: { type: "object", properties: { running: { type: "boolean" } },
          required: ["running"], additionalProperties: false },
        execute: createSafeToolExecutor("coulomb3d_set_playback", async ({ running }) => {
          if (typeof running !== "boolean") throw new Error("running must be boolean");
          if (running) operationsRef.current.startSimulation();
          else operationsRef.current.pauseSimulation();
          return { running };
        }),
      },
      {
        name: "esbiko_coulomb3d_reset",
        description: "Pause and reset particle positions and velocities.",
        inputSchema: empty,
        execute: createSafeToolExecutor("coulomb3d_reset", async () => {
          operationsRef.current.resetSimulation();
          return { reset: true, running: false };
        }),
      },
    ];
    registerWebMcpTools({ modelContext: getDocumentModelContext(), tools:remote.requested?tools.slice(0,1):tools, signal: controller.signal })
      .catch((error) => { if (!controller.signal.aborted) console.warn("Coulomb3D WebMCP:", error); });
    return () => controller.abort();
  }, [initialMcp,remote.requested]);

  const sphere1Color = q1 === 0 ? "#94a3b8" : q1 > 0 ? "#ff4444" : "#4444ff";
  const sphere2Color = q2 === 0 ? "#94a3b8" : q2 > 0 ? "#ff4444" : "#4444ff";

  const p1Array = [pos1.x, pos1.y, pos1.z];
  const p2Array = [pos2.x, pos2.y, pos2.z];

  return (
    <div className="h-full w-full overflow-y-auto p-6 bg-gradient-to-br from-[#1a1a2e] to-[#16213e]">
      <div className="max-w-7xl mx-auto">
        <div className="mb-8 text-center">
          <h1 className="text-4xl font-bold text-white mb-2">
            Coulomb's Law (3D)
          </h1>
          <p className="text-white/70">
            Control X, Y, and Z coordinates of charges
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 relative">
            <ThreeDCanvas
              height={600}
              cameraPosition={[0, 6, 15]}
              showStars={false} // REMOVED STARS
            >
              <gridHelper args={[30, 30, 0x444444, 0x222222]} />
              <axesHelper args={[5]} />

              <GizmoHelper alignment="bottom-right" margin={[80, 80]}>
                <GizmoViewport
                  axisColors={["#9d4b4b", "#2f7f4f", "#3b5b9d"]}
                  labelColor="white"
                />
              </GizmoHelper>

              <Line
                points={[p1Array, p2Array]}
                color="white"
                opacity={0.3}
                transparent
                lineWidth={1}
                dashed
                dashScale={2}
              />

              {/* Electric Field (Arrows) */}
              {showField && (
                <ElectricField3D q1={q1} q2={q2} pos1={pos1} pos2={pos2} />
              )}

              {/* Flux Lines (Curves) */}
              {showFlux && (
                <FluxLines3D q1={q1} q2={q2} pos1={pos1} pos2={pos2} />
              )}

              {force?.valid && force.newtons > 0 && <ForceArrows pos1={pos1} pos2={pos2} force={force} />}

              <Sphere position={p1Array} args={[0.5, 32, 32]}>
                <meshStandardMaterial
                  color={sphere1Color}
                  emissive={sphere1Color}
                  emissiveIntensity={0.6}
                />
                <ChargeLabel value={q1} offset={1.2} />
              </Sphere>

              <Sphere position={p2Array} args={[0.5, 32, 32]}>
                <meshStandardMaterial
                  color={sphere2Color}
                  emissive={sphere2Color}
                  emissiveIntensity={0.6}
                />
                <ChargeLabel value={q2} offset={distance < 1.5 ? -1.2 : 1.2} />
              </Sphere>
            </ThreeDCanvas>

            <div className="absolute bottom-4 left-4 bg-black/50 backdrop-blur text-white text-xs p-3 rounded-lg border border-white/10 pointer-events-none">
              <p className="font-bold mb-1">Controls:</p>
              <ul className="space-y-1 text-white/70">
                <li>🖱️ Left Click + Drag: Rotate</li>
                <li>🖱️ Right Click + Drag: Pan</li>
                <li>🖱️ Scroll: Zoom</li>
              </ul>
            </div>
          </div>

          <div className="lg:col-span-1">
            {remote.requested && <div role="status" className="mb-3 p-3 rounded-lg text-sm bg-slate-900 text-white"
              data-electrostatic-session="" data-revision={revision} data-newtons={revision===null?undefined:force.newtons}
              data-distance={revision===null?undefined:distance} data-direction={revision===null?undefined:force.direction}>
              Static charges · {remote.status}
              {revision!==null && <div>q₁ {q1} µC · q₂ {q2} µC · {distance.toFixed(3)} m · {force.valid?force.newtons.toPrecision(5)+" N · "+force.direction:"Undefined force"}</div>}
              <div>Change values in the private session. Open a local lab for animated motion.</div>
            </div>}
            <p className="mb-2 text-sm text-slate-200">Arrows show direction only. Read force in newtons.</p>
            <CoulombsLawControls
              readOnly={remote.requested}
              q1={q1}
              setQ1={setQ1}
              q2={q2}
              setQ2={setQ2}
              pos1={pos1}
              updatePos1={updatePos1}
              pos2={pos2}
              updatePos2={updatePos2}
              k={k}
              setK={setK}
              force={force}
              distance={distance}
              isSimulating={isSimulating}
              onStart={startSimulation}
              onPause={pauseSimulation}
              onReset={resetSimulation}
              showZ={true}
              showField={showField}
              setShowField={setShowField}
              showFlux={showFlux}
              setShowFlux={setShowFlux}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default CoulombsLaw3DSimulator;
