import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Float, PresentationControls, ContactShadows } from '@react-three/drei';
import WebGLSafeCanvas, { usePrefersReducedMotion } from './WebGLSafeCanvas.jsx';

function MedicineBottle() {
  return (
    <group position={[0.1, -0.05, 0]}>
      {/* Bottle Body */}
      <mesh position={[0, -0.15, 0]} castShadow>
        <cylinderGeometry args={[0.62, 0.62, 1.35, 36]} />
        <meshPhysicalMaterial
          color="#F7FBFB"
          roughness={0.18}
          metalness={0.02}
          clearcoat={0.75}
          clearcoatRoughness={0.15}
        />
      </mesh>
      {/* Bottle Neck */}
      <mesh position={[0, 0.6, 0]}>
        <cylinderGeometry args={[0.42, 0.5, 0.22, 32]} />
        <meshPhysicalMaterial color="#DCE9EA" roughness={0.25} />
      </mesh>
      {/* Teal Cap */}
      <mesh position={[0, 0.82, 0]} castShadow>
        <cylinderGeometry args={[0.48, 0.48, 0.28, 32]} />
        <meshPhysicalMaterial
          color="#159B91"
          roughness={0.28}
          metalness={0.08}
          clearcoat={0.4}
        />
      </mesh>
      {/* Front Teal Label */}
      <mesh position={[0, -0.12, 0.61]}>
        <boxGeometry args={[0.72, 0.62, 0.04]} />
        <meshPhysicalMaterial color="#159B91" roughness={0.3} />
      </mesh>
      {/* White Medical Cross on Label */}
      <mesh position={[0, -0.12, 0.64]}>
        <boxGeometry args={[0.34, 0.1, 0.02]} />
        <meshStandardMaterial color="#FFFFFF" />
      </mesh>
      <mesh position={[0, -0.12, 0.64]}>
        <boxGeometry args={[0.1, 0.34, 0.02]} />
        <meshStandardMaterial color="#FFFFFF" />
      </mesh>
    </group>
  );
}

function MedicineCapsule() {
  return (
    <group position={[-1.05, -0.58, 0.45]} rotation={[0.35, 0.4, 0.95]}>
      {/* White Half */}
      <mesh position={[0, 0.15, 0]}>
        <capsuleGeometry args={[0.17, 0.26, 12, 24]} />
        <meshPhysicalMaterial color="#FFFFFF" roughness={0.15} clearcoat={0.85} />
      </mesh>
      {/* Teal Half */}
      <mesh position={[0, -0.15, 0]}>
        <capsuleGeometry args={[0.175, 0.26, 12, 24]} />
        <meshPhysicalMaterial color="#20A99D" roughness={0.18} clearcoat={0.8} />
      </mesh>
    </group>
  );
}

function BlisterPack() {
  return (
    <group position={[1.02, -0.48, 0.35]} rotation={[-0.3, -0.4, 0.15]}>
      <mesh>
        <boxGeometry args={[0.75, 0.52, 0.06]} />
        <meshPhysicalMaterial color="#F7FBFB" roughness={0.2} clearcoat={0.5} />
      </mesh>
      {[
        [-0.18, 0.1],
        [0.18, 0.1],
        [-0.18, -0.1],
        [0.18, -0.1],
      ].map(([x, y], i) => (
        <mesh key={i} position={[x, y, 0.05]}>
          <sphereGeometry args={[0.1, 18, 18]} />
          <meshPhysicalMaterial color="#C8E8E9" roughness={0.15} clearcoat={0.9} />
        </mesh>
      ))}
    </group>
  );
}

function FallbackSvg() {
  return (
    <svg viewBox="0 0 240 200" className="w-72 h-56 drop-shadow-sm" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="125" cy="175" rx="95" ry="14" fill="#DCE9EA" />
      <rect x="85" y="68" width="76" height="98" rx="16" fill="#FFFFFF" stroke="#DCE9EA" strokeWidth="2" />
      <rect x="92" y="48" width="62" height="22" rx="6" fill="#159B91" />
      <rect x="98" y="96" width="50" height="44" rx="10" fill="#159B91" />
      <path d="M123 107 V129 M112 118 H134" stroke="#FFFFFF" strokeWidth="5.5" strokeLinecap="round" />
    </svg>
  );
}

function InteractivePharmacyGroup({ reduced, hovered }) {
  const groupRef = useRef();

  useFrame((state) => {
    if (reduced || !groupRef.current) return;
    const targetY = hovered.current ? state.pointer.x * 0.55 : 0;
    const targetX = hovered.current ? -state.pointer.y * 0.3 : 0;
    groupRef.current.rotation.y += (targetY - groupRef.current.rotation.y) * 0.08;
    groupRef.current.rotation.x += (targetX - groupRef.current.rotation.x) * 0.08;
  });

  return (
    <group ref={groupRef} scale={0.95}>
      <MedicineBottle />
      <MedicineCapsule />
      <BlisterPack />
    </group>
  );
}

export default function PharmacyHero3D() {
  const reduced = usePrefersReducedMotion();
  const hovered = useRef(false);

  return (
    <div
      className="w-72 h-56 relative touch-none select-none cursor-grab active:cursor-grabbing"
      onPointerEnter={() => { hovered.current = true; }}
      onPointerMove={() => { hovered.current = true; }}
      onPointerLeave={() => { hovered.current = false; }}
      onTouchStart={() => { hovered.current = true; }}
      onTouchEnd={() => { hovered.current = false; }}
    >
      <WebGLSafeCanvas
        camera={{ position: [0, 0.35, 3.8], fov: 38 }}
        frameloop={reduced ? 'demand' : 'always'}
        fallback={<FallbackSvg />}
      >
        <ambientLight intensity={1.15} color="#FFFFFF" />
        <directionalLight position={[4, 6, 5]} intensity={1.1} color="#FFFFFF" />
        <pointLight position={[-3, 2, 3]} intensity={0.7} color="#C8E8E9" />

        <PresentationControls
          global={false}
          cursor={true}
          snap={true}
          speed={1.4}
          zoom={1}
          rotation={[0.05, -0.25, 0]}
          polar={[-0.45, 0.45]}
          azimuth={[-0.9, 0.9]}
        >
          <Float speed={reduced ? 0 : 1.4} rotationIntensity={0.18} floatIntensity={0.28}>
            <InteractivePharmacyGroup reduced={reduced} hovered={hovered} />
          </Float>
        </PresentationControls>

        <ContactShadows position={[0, -1.05, 0]} opacity={0.22} scale={4.5} blur={2.4} far={2.5} color="#159B91" />
      </WebGLSafeCanvas>
    </div>
  );
}
