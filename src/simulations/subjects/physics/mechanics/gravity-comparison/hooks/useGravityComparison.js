import { useLiveControls } from "@/platform/control/useLiveControls.js";
// src/simulations/subjects/physics/mechanics/gravity-comparison/hooks/useGravityComparison.js
// Custom hook that manages animation timing, physics updates, selected world, pan/zoom view state, and simulation state.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  ANIMATION_SETTINGS,
  DEFAULT_FREE_FALL_SETTINGS,
  DEFAULT_PROJECTILE_SETTINGS,
  DEFAULT_SIMULATION_MODE,
  GRAVITY_WORLDS,
  SIMULATION_MODES,
} from "../constants";

import { degToRad, updateTrailPoints } from "../utils/gravityMotion";
import { readEmbeddedMcpParameters } from "@/platform/agent";

function getInitialVelocity(mode, projectileSettings) {
  if (mode !== SIMULATION_MODES.PROJECTILE) {
    return { x: 0, y: 0 };
  }

  const angleRad = degToRad(projectileSettings.angleDeg);

  return {
    x: projectileSettings.speed * Math.cos(angleRad),
    y: projectileSettings.speed * Math.sin(angleRad),
  };
}

function createInitialBodies(
  mode = DEFAULT_SIMULATION_MODE,
  projectileSettings = DEFAULT_PROJECTILE_SETTINGS,
  freeFallSettings = DEFAULT_FREE_FALL_SETTINGS,
) {
  const initialY =
    mode === SIMULATION_MODES.PROJECTILE
      ? projectileSettings.height
      : freeFallSettings.height;

  return GRAVITY_WORLDS.map((world) => ({
    ...world,
    position: { x: 0, y: initialY },
    velocity: getInitialVelocity(mode, projectileSettings),
    hasLanded: false,
    trail: [{ x: 0, y: initialY }],
    impactTime: null,
    maxHeight: initialY,
    impactSpeed: null,
  }));
}

export function useGravityComparison() {
  const initialMcpRef = useRef(null);

  if (!initialMcpRef.current) {
    initialMcpRef.current = readEmbeddedMcpParameters(
      "physics.mechanics.gravity-comparison",
      {
        mode: DEFAULT_SIMULATION_MODE,
        freeFallHeight: DEFAULT_FREE_FALL_SETTINGS.height,
        projectileSpeed: DEFAULT_PROJECTILE_SETTINGS.speed,
        projectileAngleDeg: DEFAULT_PROJECTILE_SETTINGS.angleDeg,
      },
    );
  }

  const initialMcp = initialMcpRef.current;
  const initialProjectileSettings = {
    ...DEFAULT_PROJECTILE_SETTINGS,
    speed: initialMcp.values.projectileSpeed,
    angleDeg: initialMcp.values.projectileAngleDeg,
  };
  const initialFreeFallSettings = {
    ...DEFAULT_FREE_FALL_SETTINGS,
    height: initialMcp.values.freeFallHeight,
  };

  const [mode, setModeState] = useState(initialMcp.values.mode);
  const [isRunning, setIsRunning] = useState(false);
  const [time, setTime] = useState(0);
  const [selectedWorldId, setSelectedWorldId] = useState("earth");

  const [viewOptions, setViewOptions] = useState({
    showTrails: true,
    showGrid: true,
    showLabels: true,
    showHeightLines: true,
  });

  const [viewTransform, setViewTransform] = useState({
    scale: 1,
    panX: 0,
    panY: 0,
  });

  const [freeFallSettings, setFreeFallSettings] = useState(
    initialFreeFallSettings,
  );

  const [projectileSettings, setProjectileSettings] = useState(
    initialProjectileSettings,
  );

  const [bodies, setBodies] = useState(() =>
    createInitialBodies(
      initialMcp.values.mode,
      initialProjectileSettings,
      initialFreeFallSettings,
    ),
  );

  const animationRef = useRef(null);
  const lastTimestampRef = useRef(null);

  const enabledBodies = useMemo(
    () => bodies.filter((body) => body.enabled),
    [bodies],
  );

  const selectedBody = useMemo(
    () => bodies.find((body) => body.id === selectedWorldId) || enabledBodies[0] || bodies[0],
    [bodies, enabledBodies, selectedWorldId],
  );

  const resetSimulation = useCallback(() => {
    setIsRunning(false);
    setTime(0);
    setBodies(createInitialBodies(mode, projectileSettings, freeFallSettings));
    lastTimestampRef.current = null;

    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }
  }, [freeFallSettings, mode, projectileSettings]);

  const setMode = useCallback(
    (nextMode) => {
      setModeState(nextMode);
      setIsRunning(false);
      setTime(0);
      setBodies(createInitialBodies(nextMode, projectileSettings, freeFallSettings));
      lastTimestampRef.current = null;
    },
    [freeFallSettings, projectileSettings],
  );

  const toggleWorld = useCallback(
    (worldId) => {
      setBodies((currentBodies) =>
        currentBodies.map((body) =>
          body.id === worldId
            ? {
                ...body,
                enabled: !body.enabled,
                position: {
                  x: 0,
                  y:
                    mode === SIMULATION_MODES.PROJECTILE
                      ? projectileSettings.height
                      : freeFallSettings.height,
                },
                velocity: getInitialVelocity(mode, projectileSettings),
                hasLanded: false,
                trail: [
                  {
                    x: 0,
                    y:
                      mode === SIMULATION_MODES.PROJECTILE
                        ? projectileSettings.height
                        : freeFallSettings.height,
                  },
                ],
                impactTime: null,
                impactSpeed: null,
              }
            : body,
        ),
      );
    },
    [freeFallSettings.height, mode, projectileSettings],
  );

  const updateViewOption = useCallback((key, value) => {
    setViewOptions((current) => ({
      ...current,
      [key]: value,
    }));
  }, []);

  const resetView = useCallback(() => {
    setViewTransform({
      scale: 1,
      panX: 0,
      panY: 0,
    });
  }, []);

  const zoomView = useCallback((direction) => {
  setViewTransform((current) => {
    const nextScale =
      direction > 0
        ? Math.min(current.scale * 1.12, 5)
        : Math.max(current.scale / 1.12, 0.12);

    return {
      ...current,
      scale: nextScale,
    };
  });
}, []);

  const panView = useCallback((deltaX, deltaY) => {
    setViewTransform((current) => ({
      ...current,
      panX: current.panX + deltaX,
      panY: current.panY + deltaY,
    }));
  }, []);

  const lastElapsed = useRef(0);
  useEffect(() => { if (!isRunning) lastElapsed.current = time; }, [time, isRunning]);
  const advanceBodies = useCallback((currentBodies, dt, nextTime) =>
    currentBodies.map(body => {
      if (!body.enabled || body.hasLanded || dt <= 0) return body;
      const x = body.position.x + body.velocity.x * dt;
      const y = body.position.y + body.velocity.y * dt - 0.5 * body.gravity * dt * dt;
      const vy = body.velocity.y - body.gravity * dt;
      const landing = y <= 0 && vy < 0;
      const point = { x, y: landing ? 0 : y };
      return {
        ...body, position: point,
        velocity: landing ? {x:0,y:0} : {x:body.velocity.x, y:vy},
        hasLanded: landing,
        impactTime: landing ? nextTime : body.impactTime,
        impactSpeed: landing ? Math.hypot(body.velocity.x,vy) : body.impactSpeed,
        maxHeight: Math.max(body.maxHeight || 0, point.y),
        trail: updateTrailPoints({trail:body.trail,point,maxTrailPoints:ANIMATION_SETTINGS.maxTrailPoints}),
      };
    }), []);

  const updateFrame = useCallback(
    (timestamp) => {
      if (!lastTimestampRef.current) {
        lastTimestampRef.current = timestamp;
      }

      const deltaSeconds =
        ((timestamp - lastTimestampRef.current) / 1000) *
        ANIMATION_SETTINGS.timeScale;

      lastTimestampRef.current = timestamp;

      setTime(now=>now+deltaSeconds);
      lastElapsed.current+=deltaSeconds;
      const timeAtFrame=lastElapsed.current;
      setBodies(current=>advanceBodies(current,deltaSeconds,timeAtFrame));

      animationRef.current = requestAnimationFrame(updateFrame);
    },
    [advanceBodies],
  );

  useEffect(() => {
    if (!isRunning) {
      lastTimestampRef.current = null;

      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }

      return;
    }

    animationRef.current = requestAnimationFrame(updateFrame);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [isRunning, updateFrame]);

  const allEnabledBodiesHaveLanded = useMemo(
    () =>
      enabledBodies.length > 0 &&
      enabledBodies.every((body) => body.hasLanded),
    [enabledBodies],
  );

  useEffect(() => {
    if (allEnabledBodiesHaveLanded) {
      setIsRunning(false);
    }
  }, [allEnabledBodiesHaveLanded]);

  useLiveControls("physics.mechanics.gravity-comparison", {
    read: () => ({
      running: isRunning, elapsedSeconds: time,
      parameters: { mode, freeFallHeight: freeFallSettings.height,
        projectileSpeed: projectileSettings.speed, projectileAngleDeg: projectileSettings.angleDeg,
        ...viewOptions, ...viewTransform, selectedWorldId,
        ...Object.fromEntries(bodies.map((body) => [`enable_${body.id}`, body.enabled])) },
      bodies: enabledBodies.map(({ id, gravity, position, velocity, hasLanded, impactTime, impactSpeed, maxHeight }) =>
        ({ id, gravity, position, velocity, hasLanded, impactTime, impactSpeed, maxHeight })),
    }),
    configure: (patch) => {
      const nextMode = patch.mode ?? mode;
      const fall = { ...freeFallSettings, height: patch.freeFallHeight ?? freeFallSettings.height };
      const launch = { ...projectileSettings, speed: patch.projectileSpeed ?? projectileSettings.speed,
        angleDeg: patch.projectileAngleDeg ?? projectileSettings.angleDeg };
      const restart = ["mode", "freeFallHeight", "projectileSpeed", "projectileAngleDeg"]
        .some((key) => key in patch) || bodies.some((body) => `enable_${body.id}` in patch);
      if (restart) {
        const next = createInitialBodies(nextMode, launch, fall).map((body, i) => ({
          ...body, enabled: patch[`enable_${body.id}`] ?? bodies[i].enabled,
        }));
        if (!next.some((body) => body.enabled)) throw new Error("Enable at least one world");
        setModeState(nextMode);
        setFreeFallSettings(fall);
        setProjectileSettings(launch);
        lastTimestampRef.current = null;
        setTime(0);
        setBodies(next);
      }
      if ("selectedWorldId" in patch) setSelectedWorldId(patch.selectedWorldId);
      for (const key of Object.keys(viewOptions)) {
        if (key in patch) updateViewOption(key, patch[key]);
      }
      setViewTransform((current) => ({ scale: patch.scale ?? current.scale,
        panX: patch.panX ?? current.panX, panY: patch.panY ?? current.panY }));
    },
    advance: seconds => {
      let next=bodies,t=time;
      const n=Math.ceil(seconds*120),dt=seconds/n;
      for(let i=0;i<n;i++){
        if(next.every(b=>!b.enabled||b.hasLanded))break;
        t+=dt;
        next=advanceBodies(next,dt,t);
      }
      setTime(t);setBodies(next);
    },
    play: () => {
      if (!enabledBodies.length || allEnabledBodiesHaveLanded) {
        throw new Error("Reset the experiment or enable a world before playing");
      }
      setIsRunning(true);
    },
    pause: () => setIsRunning(false),
    reset: resetSimulation,
  });

  return {
    embeddedMcpApp: initialMcp.embeddedMcpApp,
    mode,
    setMode,

    isRunning,
    setIsRunning,

    time,
    bodies,
    enabledBodies,
    selectedBody,
    selectedWorldId,
    setSelectedWorldId,

    freeFallSettings,
    setFreeFallSettings,

    projectileSettings,
    setProjectileSettings,

    viewOptions,
    updateViewOption,

    viewTransform,
    resetView,
    zoomView,
    panView,

    toggleWorld,
    resetSimulation,
  };
}