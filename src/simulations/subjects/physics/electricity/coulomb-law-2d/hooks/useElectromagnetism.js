import { useLiveControls } from "@/platform/control/useLiveControls.js";
import { useRef } from "react";
import { useElectromagnetismCore } from "@/simulations/subjects/physics/electricity/_shared/hooks/useElectromagnetismCore";
import { readEmbeddedMcpParameters } from "@/platform/agent";

export function useElectromagnetism() {
  const initialMcpRef = useRef(null);

  if (!initialMcpRef.current) {
    initialMcpRef.current = readEmbeddedMcpParameters(
      "physics.electricity.coulomb-law-2d",
      {
        q1: 1,
        q2: -1,
        x1: -3,
        y1: 0,
        x2: 3,
        y2: 0,
        k: 8.99,
      },
    );
  }

  const initialMcp = initialMcpRef.current;
  const core = useElectromagnetismCore({
    initialQ1: initialMcp.values.q1,
    initialQ2: initialMcp.values.q2,
    initialPos1: { x: initialMcp.values.x1, y: initialMcp.values.y1, z: 0 },
    initialPos2: { x: initialMcp.values.x2, y: initialMcp.values.y2, z: 0 },
    initialK: initialMcp.values.k,
  });

  useLiveControls("physics.electricity.coulomb-law-2d", {
    read: () => ({
      running: core.isSimulating, elapsedSeconds: core.elapsed.current, distanceM: core.distance, force: { ...core.force },
      parameters: { q1: core.q1, q2: core.q2, k: core.k,
        x1: core.pos1.x, y1: core.pos1.y, x2: core.pos2.x, y2: core.pos2.y,
        showField: core.showField, showFlux: core.showFlux },
    }),
    configure: (patch) => {
      const setters = { q1: core.setQ1, q2: core.setQ2, k: core.setK,
        showField: core.setShowField, showFlux: core.setShowFlux };
      for (const [key, set] of Object.entries(setters)) if (key in patch) set(patch[key]);
      for (const axis of ["x", "y"]) {
        if (axis + "1" in patch) core.updatePos1(axis, patch[axis + "1"]);
        if (axis + "2" in patch) core.updatePos2(axis, patch[axis + "2"]);
      }
    },
    advance: core.advance,
    play: core.startSimulation,
    pause: core.pauseSimulation,
    reset: core.resetSimulation,
  });

  return {
    ...core,
    embeddedMcpApp: initialMcp.embeddedMcpApp,
  };
}

export default useElectromagnetism;
