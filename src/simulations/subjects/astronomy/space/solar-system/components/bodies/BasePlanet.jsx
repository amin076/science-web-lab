// src/simulations/subjects/astronomy/space/solar-system/components/bodies/BasePlanet.jsx
import EarthLayers from "../../../solar-system-v2/EarthLayers";
import React, { useRef, useState, useEffect } from "react";
import {solarPlanetPosition} from "@/esbiko-physics/astronomy/solarSessionModel.js";
import {useSolarSessionClock} from "../../physics/SolarSessionClock.jsx";
import { useFrame, useLoader } from "@react-three/fiber";
import { TextureLoader } from "three";
import { Line } from "@react-three/drei";
import SharedRotationAxis from "../labels/SharedRotationAxis";
import * as THREE from "three";
import PlanetLabel from "../labels/PlanetLabel";
import SaturnRings from "../panels/planetMoonComparison/SaturnRings";

export default function BasePlanet({
  name,
  data,
  texturePath,
  speed = 1,
  showTrails = false,
  showAxis = false,
  showLabels = true,
  onPositionUpdate,
  overridePosition,
  children,
}) {
  const sessionClock=useSolarSessionClock();
  const groupRef = useRef(null);
  const spinRef = useRef(null);

  const [trailPoints, setTrailPoints] = useState([]);

  // ✅ Reuse vectors to avoid GC/memory leaks
  const worldPosRef = useRef(new THREE.Vector3());
  const overrideVecRef = useRef(new THREE.Vector3());

  // ✅ Always call useLoader (never conditionally)
  const fallbackTexture = "/textures/mercury.jpg";
  const texture = useLoader(TextureLoader, texturePath || fallbackTexture);

  // Clear trails when orbit changes
  useEffect(() => {
    setTrailPoints([]);
  }, [data?.orbitMajor, data?.orbitMinor, data?.focusOffset,sessionClock?.epochDays]);

  useFrame(({ clock }, delta) => {
    if (!data) return;
    if (!groupRef.current) return;

    // 🧭 Override mode (size comparison, etc.)
    if (overridePosition) {
      overrideVecRef.current.set(
        overridePosition[0] || 0,
        overridePosition[1] || 0,
        overridePosition[2] || 0,
      );
      groupRef.current.position.lerp(overrideVecRef.current, 0.1);

      if (spinRef.current) {
        spinRef.current.rotation.y += 0.5 * delta;
      }
      return;
    }

    // Only the decorative home-page scene runs outside the lab's shared clock.
    const phase = sessionClock
      ? sessionClock.current.phaseSeconds
      : clock.getElapsedTime() * speed * 0.1;
    const [x,,z]=solarPlanetPosition(data,phase,sessionClock?.epochDays);

    groupRef.current.position.set(x, 0, z);

    // --- World Position (for camera / parent HUD / trails) ---
    groupRef.current.getWorldPosition(worldPosRef.current);

    if (onPositionUpdate) {
      onPositionUpdate([
        worldPosRef.current.x,
        worldPosRef.current.y,
        worldPosRef.current.z,
      ]);
    }

    if (showTrails) {
      // NOTE: this setState every frame can be heavy.
      // Works fine for now; later we can optimize with a ref + throttling.
      setTrailPoints((prev) => {
        const p = [
          worldPosRef.current.x,
          worldPosRef.current.y,
          worldPosRef.current.z,
        ];
        const next =
          prev.length > 399 ? prev.slice(prev.length - 399) : prev.slice();
        next.push(p);
        return next;
      });
    }

    // --- Spin ---
    if (spinRef.current) {
      const rotationPeriod = data.rotation || 1;
      if(sessionClock?.v2)spinRef.current.rotation.y=(sessionClock.epochDays+phase)*2*Math.PI/rotationPeriod;
      else if (sessionClock) {
        // A tilt over 90° already reverses the axial direction.
        spinRef.current.rotation.y = -phase * 2 * Math.PI / Math.abs(rotationPeriod);
      }
      else spinRef.current.rotation.y += 0.01 * (1 / rotationPeriod) * speed;
    }
  });

  if (!data) return null;

  return (
    <>
      <group rotation={[0, 0, ((data.inclination || 0) * Math.PI) / 180]}>
        <group ref={groupRef}>
          <group
            rotation={[0, 0, -(((data.inclination || 0) * Math.PI) / 180)]}
          >
            <group rotation={[0, 0, ((data.tilt || 0) * Math.PI) / 180]}>
              {showAxis && <SharedRotationAxis radius={data.radius} />}

              <group ref={spinRef}>
                <mesh castShadow receiveShadow>
                  <sphereGeometry args={[data.radius, 64, 64]} />
                  <meshStandardMaterial
                    map={texture}
                    roughness={0.8}
                    metalness={0.1}
                  />
                </mesh>

                {sessionClock?.v2 && name==="Earth" && <EarthLayers radius={data.radius} clock={sessionClock}/>}
                {/* Atmosphere Glow */}
                {data.atmosphereColor && (
                  <mesh scale={[1.02, 1.02, 1.02]}>
                    <sphereGeometry args={[data.radius, 32, 32]} />
                    <meshBasicMaterial
                      color={data.atmosphereColor}
                      transparent
                      opacity={0.1}
                      blending={THREE.AdditiveBlending}
                      side={THREE.BackSide}
                    />
                  </mesh>
                )}

                {/* Rings */}
                {name === "Saturn" && data.rings && (
                  <SaturnRings radius={data.radius} rings={data.rings} />
                )}
              </group>

              {/* Label */}
              {showLabels && (!sessionClock?.v2 || sessionClock.focus===name.toLowerCase() || (sessionClock.focus==="system" && data.year>=4333)) && (
                <PlanetLabel
                  name={name}
                  radius={data.radius}
                  color={data.atmosphereColor || "white"}
                />
              )}
            </group>
            {children}
          </group>
        </group>
      </group>

      {/* Trails */}
      {showTrails && trailPoints.length > 1 && (
        <Line
          points={trailPoints}
          color={data.trailColor || "white"}
          lineWidth={1}
          transparent
          opacity={0.5}
        />
      )}
    </>
  );
}
