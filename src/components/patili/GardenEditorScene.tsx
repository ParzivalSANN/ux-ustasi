'use client';

import * as React from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { OrthographicCamera } from '@react-three/drei';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import { MODEL_PARTS } from '@/components/patili/models';
import { DropItem, PLOT_H, SLOTS, WalkingAnimal } from '@/components/patili/VillageScene';
import { draftItems, type Draft } from '@/lib/patili/garden-draft';
import { animalsFor } from '@/lib/patili/rules';

/** Ekran koordinatından hangi arsanın (bahçe içi sıra) üstünde olunduğunu bulur (sürükle-bırak için). */
export type PlotPicker = (clientX: number, clientY: number) => number | null;

const GAP = 1.12;
const plotGeo = new RoundedBoxGeometry(1, PLOT_H, 1, 2, 0.07);
const COLORS = { base: '#5aa63f', hover: '#8fd16a', ring: '#FF7A1A' };

/** Arsa i'nin bahçe içindeki konumu (satır satır, bahçe merkezde). */
const plotPos = (i: number, w: number, h: number): [number, number] => [
  ((i % w) - (w - 1) / 2) * GAP,
  (Math.floor(i / w) - (h - 1) / 2) * GAP,
];

function Picker({ pickerRef, plots }: { pickerRef: React.MutableRefObject<PlotPicker | null>; plots: React.RefObject<(THREE.Mesh | null)[]> }) {
  const { camera, gl, raycaster } = useThree();
  React.useEffect(() => {
    const ndc = new THREE.Vector2();
    pickerRef.current = (x, y) => {
      const rect = gl.domElement.getBoundingClientRect();
      ndc.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const meshes = (plots.current ?? []).filter((m): m is THREE.Mesh => Boolean(m));
      const hit = raycaster.intersectObjects(meshes, false)[0];
      return hit ? (hit.object.userData.index as number) : null;
    };
    return () => {
      pickerRef.current = null;
    };
  }, [camera, gl, raycaster, pickerRef, plots]);
  return null;
}

function FitCamera({ w, h }: { w: number; h: number }) {
  const { camera, size } = useThree();
  React.useEffect(() => {
    const cam = camera as THREE.OrthographicCamera;
    // İzometrik izdüşüm: genişlik ≈ (W+D)/√2, yükseklik ≈ (W+D)/√6 (+ model yüksekliği payı)
    const span = (w + h) * GAP + 0.6;
    cam.zoom = Math.min(size.width / (span * 0.78), size.height / (span * 0.5 + 0.9));
    cam.lookAt(0, 0.2, 0);
    cam.updateProjectionMatrix();
  }, [camera, size.width, size.height, w, h]);
  return null;
}

export function GardenEditorScene({
  draft,
  w,
  h,
  hoverPlot,
  lastAdded,
  pickerRef,
  onPlotClick,
  onPlotHover,
  armed,
  reduced,
  capture = false,
}: {
  draft: Draft;
  w: number;
  h: number;
  hoverPlot: number | null;
  lastAdded: { plot: number; index: number; at: number } | null;
  pickerRef: React.MutableRefObject<PlotPicker | null>;
  onPlotClick: (plot: number) => void;
  onPlotHover: (plot: number | null) => void;
  /** Bir kart seçiliyse arsalar tıklanabilir görünür */
  armed: boolean;
  reduced: boolean;
  /** Görüntü PNG'ye alınacaksa (sahiplik belgesi) çizim tamponu korunur */
  capture?: boolean;
}) {
  const plots = React.useRef<(THREE.Mesh | null)[]>([]);
  const counts: Record<string, number> = {};
  const animals = animalsFor(draftItems(draft)).map((s) => ({ species: s, key: `${s}-${(counts[s] = (counts[s] ?? 0) + 1)}` }));
  const arrivals = React.useRef(new Map<string, number>());
  for (const a of animals) if (!arrivals.current.has(a.key)) arrivals.current.set(a.key, reduced ? 0 : performance.now() + 500);
  for (const k of [...arrivals.current.keys()]) if (!animals.some((a) => a.key === k)) arrivals.current.delete(k);
  const halfW = (w * GAP) / 2;
  const halfH = (h * GAP) / 2;

  return (
    <Canvas shadows dpr={[1, 2]} gl={{ antialias: true, preserveDrawingBuffer: capture }}>
      <color attach="background" args={['#dff0e0']} />
      <OrthographicCamera makeDefault position={[4, 4, 4]} near={-50} far={50} />
      <FitCamera w={w} h={h} />
      <hemisphereLight args={['#f2f8ff', '#6b8f4a', 1.1]} />
      <directionalLight position={[3, 6, 2]} intensity={2.3} color="#fff1d6" castShadow shadow-mapSize={[1024, 1024]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow raycast={() => null}>
        <planeGeometry args={[w * GAP + 6, h * GAP + 4]} />
        <meshStandardMaterial color="#d9c39a" roughness={1} />
      </mesh>
      {draft.map((items, i) => {
        const [x, z] = plotPos(i, w, h);
        return (
          <group key={i} position={[x, 0, z]}>
            <mesh
              ref={(m) => {
                plots.current[i] = m;
              }}
              userData={{ index: i }}
              geometry={plotGeo}
              position={[0, PLOT_H / 2, 0]}
              receiveShadow
              onClick={(e) => {
                e.stopPropagation();
                onPlotClick(i);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                onPlotHover(i);
                if (armed) document.body.style.cursor = 'copy';
              }}
              onPointerOut={() => {
                onPlotHover(null);
                document.body.style.cursor = '';
              }}
            >
              <meshStandardMaterial color={hoverPlot === i ? COLORS.hover : COLORS.base} roughness={0.95} />
            </mesh>
            {hoverPlot === i ? (
              <mesh position={[0, PLOT_H + 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
                <ringGeometry args={[0.5, 0.56, 4, 1, Math.PI / 4]} />
                <meshBasicMaterial color={COLORS.ring} />
              </mesh>
            ) : null}
            {items.map((c, j) => (
              <DropItem
                key={`${i}-${j}-${c}`}
                parts={MODEL_PARTS[c]}
                x={SLOTS[j]![0]}
                z={SLOTS[j]![1]}
                animate={Boolean(lastAdded && !reduced && lastAdded.plot === i && lastAdded.index === j && performance.now() - lastAdded.at < 400)}
              />
            ))}
          </group>
        );
      })}
      {animals.map((a) => (
        <WalkingAnimal key={a.key} species={a.species} cx={0} cz={0} rx={Math.max(0.5, halfW - 0.3)} rz={Math.max(0.25, halfH - 0.25)} roadX={-halfW - 0.9} arrivedAt={arrivals.current.get(a.key)!} reduced={reduced} />
      ))}
      <Picker pickerRef={pickerRef} plots={plots} />
    </Canvas>
  );
}
