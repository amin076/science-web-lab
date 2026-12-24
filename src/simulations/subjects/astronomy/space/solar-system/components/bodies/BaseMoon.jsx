import React, { useRef } from "react";
import PlanetLabel from "../labels/PlanetLabel";
import { useFrame, useLoader } from "@react-three/fiber";
import { TextureLoader } from "three";
import { Billboard, Line } from "@react-three/drei";
import Text from "@/platform/rendering/LocalLabel.jsx";
import * as THREE from "three";

import {solarMoonPosition} from "@/esbiko-physics/astronomy/solarSessionModel.js";
import {useSolarSessionClock} from "../../physics/SolarSessionClock.jsx";

function getStableLabelAngle(name) {
  const seed = Array.from(name).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return ((seed % 360) * Math.PI) / 180;
}

export default function BaseMoon({
  name,
  data,
  speed,
  color,
  texturePath,
  showOrbit = true,
  showLabels = true,
  onPositionUpdate,
}) {
  const sessionClock=useSolarSessionClock();
  const groupRef = useRef();
  const spinRef = useRef();
  // Create a reusable vector to prevent memory leaks
  const worldPos = useRef(new THREE.Vector3());

  // 🆕 Load Texture if path is provided
  // BaseMoon.jsx (فقط بخش texture)
  const fallbackTex = "/textures/moon.jpg"; // این فایل را بذار تو public/textures/
  const texture = useLoader(TextureLoader, texturePath || fallbackTex);
  const hasTexture = Boolean(texturePath);

  useFrame(({ clock }) => {
    if (!data) return;

    const phase=sessionClock?sessionClock.current.phaseSeconds:clock.getElapsedTime()*speed;
    const [x,,z]=solarMoonPosition(data,phase,sessionClock?.epochDays);

    if (groupRef.current) {
      // Set local position
      groupRef.current.position.set(x, 0, z);

      if (spinRef.current) {
        const isTidallyLocked = data.tidalLock === true;
        const rotationPeriod = data.rotation || data.period || 1;

        if (isTidallyLocked) {
          const tidalLockOffset = data.tidalLockOffset ?? -Math.PI / 2;
          // A positive angle in the XZ orbit corresponds to a negative Y rotation.
          spinRef.current.rotation.y = !sessionClock || sessionClock.v2
            ? -Math.atan2(x, z) + tidalLockOffset
            : -Math.atan2(z, x) - Math.PI / 2 + tidalLockOffset;
        } else if (sessionClock && !sessionClock.v2) {
          spinRef.current.rotation.y = -phase * 2 * Math.PI / rotationPeriod;
        } else {
          spinRef.current.rotation.y +=
            -0.1 * (1 / Math.abs(rotationPeriod)) * speed;
        }
      }

      // 2. Calculate World Position
      groupRef.current.getWorldPosition(worldPos.current);

      // 3. Send to Parent
      if (onPositionUpdate) {
        onPositionUpdate([
          worldPos.current.x,
          worldPos.current.y,
          worldPos.current.z,
        ]);
      }
    }
  });

  if (!data) return null;

  // Determine color safely (fallback if no texture)
  const moonColor = color || data.color || "#cccccc";
  const labelAngle = data.labelAngle ?? getStableLabelAngle(name);
  const labelDistance = data.labelOrbitRadius ?? data.orbitRadius;
  const labelHeight = data.labelHeight ?? 0;
  const labelPosition = data.labelPosition || [
    labelDistance * Math.cos(labelAngle),
    labelHeight,
    labelDistance * Math.sin(labelAngle),
  ];
  const labelSize = Math.min(data.labelSize ?? 0.045, data.maxLabelSize ?? 0.06);

  return (
    <group rotation={[0, 0, ((data.inclination || 0) * Math.PI) / 180]}>
      {/* Moon Orbit Path - centered around parent planet */}
      {showOrbit && (
        <Line
          points={Array.from({ length: 129 }, (_, i) => {
            const angle = (i / 128) * Math.PI * 2;
            return [
              data.orbitRadius * Math.cos(angle),
              0,
              data.orbitRadius * Math.sin(angle),
            ];
          })}
          color={data.orbitColor || "#ffffff"}
          lineWidth={0.6}
          transparent
          opacity={0.22}
        />
      )}

      <group ref={groupRef}>
        {showLabels && sessionClock?.v2 && sessionClock.focus===name.toLowerCase() && <PlanetLabel name={name} radius={data.radius}/>}
        <group ref={spinRef}>
          <mesh>
            <sphereGeometry args={[data.radius, 16, 16]} />
            <meshStandardMaterial
              map={hasTexture ? texture : null}
              color={hasTexture ? "white" : moonColor}
              emissive={hasTexture ? "black" : moonColor}
              emissiveIntensity={hasTexture ? 0 : 0.2}
            />
          </mesh>
        </group>

      </group>

      {/* Fixed moon label: anchored to the moon's orbit instead of the moving moon. */}
      {showLabels && !sessionClock?.v2 && (
        <Billboard position={labelPosition}>
          <Text
            fontSize={labelSize}
            color={data.labelColor || "#ffffff"}
            anchorX="center"
            anchorY="bottom"
            outlineWidth={0.005}
            outlineColor="black"
          >
            {name}
          </Text>
        </Billboard>
      )}
    </group>
  );
}
