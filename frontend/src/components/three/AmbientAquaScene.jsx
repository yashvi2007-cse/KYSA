import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Float } from '@react-three/drei';
import WebGLSafeCanvas, { usePrefersReducedMotion } from './WebGLSafeCanvas.jsx';

function FloatingShapes({ reduced }) {
  const groupRef = useRef();

  useFrame((state) => {
    if (reduced || !groupRef.current) return;
    // Gentle mouse-reactive parallax
    const targetX = state.pointer.x * 0.25;
    const targetY = state.pointer.y * 0.18;
    groupRef.current.rotation.y += (targetX - groupRef.current.rotation.y) * 0.03;
    groupRef.current.rotation.x += (-targetY - groupRef.current.rotation.x) * 0.03;
  });

  return (
    <group ref={groupRef}>
      <Float speed={reduced ? 0 : 0.9} rotationIntensity={0.2} floatIntensity={0.45}>
        <mesh position={[-4.5, 2.1, -3]}>
          <icosahedronGeometry args={[1.15, 1]} />
          <meshPhysicalMaterial
            color="#20A99D"
            transparent
            opacity={0.14}
            roughness={0.25}
            metalness={0.05}
            clearcoat={0.6}
          />
        </mesh>
      </Float>

      <Float speed={reduced ? 0 : 0.7} rotationIntensity={0.18} floatIntensity={0.35}>
        <mesh position={[4.8, -1.8, -4]} rotation={[0.6, 0.4, 0]}>
          <torusGeometry args={[1.25, 0.26, 20, 48]} />
          <meshPhysicalMaterial
            color="#159B91"
            transparent
            opacity={0.12}
            roughness={0.2}
            metalness={0.1}
          />
        </mesh>
      </Float>

      <Float speed={reduced ? 0 : 1.1} rotationIntensity={0.15} floatIntensity={0.5}>
        <mesh position={[3.6, 2.5, -5]}>
          <sphereGeometry args={[0.75, 24, 24]} />
          <meshPhysicalMaterial
            color="#F7FBFB"
            transparent
            opacity={0.28}
            roughness={0.15}
          />
        </mesh>
      </Float>

      <Float speed={reduced ? 0 : 0.8} rotationIntensity={0.12} floatIntensity={0.4}>
        <mesh position={[-3.6, -2.4, -4.5]}>
          <sphereGeometry args={[0.9, 24, 24]} />
          <meshPhysicalMaterial
            color="#20A99D"
            transparent
            opacity={0.1}
            roughness={0.2}
          />
        </mesh>
      </Float>
    </group>
  );
}

export default function AmbientAquaScene() {
  const reduced = usePrefersReducedMotion();

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <WebGLSafeCanvas
        camera={{ position: [0, 0, 7], fov: 45 }}
        frameloop={reduced ? 'demand' : 'always'}
      >
        <ambientLight intensity={1.1} color="#DEEEF4" />
        <directionalLight position={[5, 6, 4]} intensity={0.9} color="#FFFFFF" />
        <pointLight position={[-4, -2, 2]} intensity={0.6} color="#20A99D" />
        <FloatingShapes reduced={reduced} />
      </WebGLSafeCanvas>
    </div>
  );
}
