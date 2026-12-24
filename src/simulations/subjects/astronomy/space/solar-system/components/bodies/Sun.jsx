// src/simulations/subjects/astronomy/space/solar-system/components/bodies/Sun.jsx
import Corona from "../../../solar-system-v2/Corona";
import {useSolarSessionClock} from "../../physics/SolarSessionClock";
import PlanetLabel from "../labels/PlanetLabel";
import SharedRotationAxis from "../labels/SharedRotationAxis";
import React, { useRef } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import { TextureLoader } from "three";
import { Line } from "@react-three/drei";
import Text from "@/platform/rendering/LocalLabel.jsx";
import SunRotationAxis from "../labels/SunRotationAxis.jsx";

export default function Sun({
  speed = 1,
  radius = 2,
  rotationPeriod = 27,
  showAxis = true,
  showLabels = true,
}) {
  const session=useSolarSessionClock();
  const meshRef = useRef();

  const sunTexture = useLoader(TextureLoader, "/textures/sun.jpg");

  useFrame(({ clock }) => {
    if (meshRef.current) {
      const currentTime = session
        ? (session.v2 ? session.current.phaseSeconds + session.epochDays : -session.current.phaseSeconds)
        : clock.getElapsedTime() * speed;
      const rotationProgress = (currentTime / rotationPeriod) * Math.PI * 2;
      meshRef.current.rotation.y = rotationProgress;
    }
  });

  const lineRadius = radius * 1.02;
  const equatorPoints = [];
  for (let i = 0; i <= 64; i++) {
    const angle = (i / 64) * Math.PI * 2;
    equatorPoints.push([
      Math.cos(angle) * lineRadius,
      0,
      Math.sin(angle) * lineRadius,
    ]);
  }

  return (
    <group>
      {/* محور چرخش خورشید */}
      {session?.v2 && <Corona radius={radius} clock={session}/>}
      {showAxis && (session?.v2?<SharedRotationAxis radius={radius} tilt={7.25}/>:<SunRotationAxis sunRadius={radius} />)}

      <mesh ref={meshRef}>
        <sphereGeometry args={[radius, 64, 64]} />
        {sunTexture ? (
          <meshStandardMaterial
            map={sunTexture}
            emissive="#FFA500"
            emissiveIntensity={1.5}
            emissiveMap={sunTexture}
          />
        ) : (
          <meshStandardMaterial
            color="#FDB813"
            emissive="#FFA500"
            emissiveIntensity={1.5}
          />
        )}

        <group>
          <Line
            points={equatorPoints}
            color="#FF0000"
            lineWidth={2}
            transparent
            opacity={0.6}
          />
          <Line
            points={[
              [0, -lineRadius, 0],
              [0, lineRadius, 0],
            ]}
            color="#FFFF00"
            lineWidth={2}
            transparent
            opacity={0.6}
          />

          <mesh position={[0, lineRadius, 0]}>
            <sphereGeometry args={[radius * 0.03, 16, 16]} />
            <meshBasicMaterial color="#FFFFFF" />
          </mesh>

          <mesh position={[lineRadius, 0, 0]}>
            <sphereGeometry args={[radius * 0.04, 16, 16]} />
            <meshBasicMaterial color="#FF0000" />
          </mesh>
        </group>
      </mesh>

      <mesh scale={1.05}>
        <sphereGeometry args={[radius, 32, 32]} />
        <meshBasicMaterial color="#FFA500" transparent opacity={0.2} />
      </mesh>

      <mesh scale={1.15}>
        <sphereGeometry args={[radius, 32, 32]} />
        <meshBasicMaterial color="#FFD700" transparent opacity={0.1} />
      </mesh>

      {showLabels && session?.v2 && ["system","sun"].includes(session.focus) && <PlanetLabel name="Sun" radius={radius}/> }
      {showLabels && !session?.v2 && <Text
        position={[0, -radius * 1.4, 0]}
        fontSize={Math.max(radius * 0.15, 0.1)}
        color="white"
        anchorX="center"
        anchorY="middle"
      >
        Sun
      </Text>}
    </group>
  );
}
