'use client';

import * as React from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html, MapControls, OrthographicCamera, PerformanceMonitor, Stats } from '@react-three/drei';
import dynamic from 'next/dynamic';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import {
  ANIMAL_PARTS,
  MODEL_PARTS,
  partGeometry,
  partMaterial,
  PartsModel,
  type Part,
} from '@/components/patili/models';
import { BLOCK, GRID_COLS, GRID_ROWS, PACKAGE_BY_ID, PLOT_COMPONENTS, type AnimalId } from '@/lib/patili/config';
import { anchorAround, CHUNK, chunksFor, validatePlacement, type Rect } from '@/lib/patili/layout';
import { animalsFor } from '@/lib/patili/rules';
import { gardenItems, gardenPlotIds, type Plot } from '@/lib/patili/service';
import { t } from '@/lib/patili/i18n';
import { usePatili } from '@/lib/patili/store';

// --- Yerleşim: 1 birim arsa, 0.1 aralık, her 10 arsada 1 birim toprak yol
const CELL = 1.1;
const ROAD = 1;
export const PLOT_H = 0.25;
// Dünya boyutu ızgaradan (ızgara sunucudan gelir; 4.000 ya da 20.000 arsa)
let W = 0;
let D = 0;
function syncWorld() {
  W = GRID_COLS * CELL + (GRID_COLS / BLOCK - 1) * ROAD;
  D = GRID_ROWS * CELL + (GRID_ROWS / BLOCK - 1) * ROAD;
}
syncWorld();
/** Dünya koordinatından en yakın arsa sütunu/satırı (görünür bölge hesabı için, yaklaşık) */
const worldToPlot = (wx: number, wz: number): [number, number] => [
  Math.floor((wx + W / 2) / (CELL + ROAD / BLOCK)),
  Math.floor((wz + D / 2) / (CELL + ROAD / BLOCK)),
];
const chunkKeyOf = (p: { x: number; y: number }) => `${Math.floor(p.x / CHUNK)},${Math.floor(p.y / CHUNK)}`;

// r3f-perf yalnızca geliştirmede (production paketine girmez)
const Perf = process.env.NODE_ENV === 'development' ? dynamic(() => import('r3f-perf').then((m) => m.Perf), { ssr: false }) : () => null;
export const SLOTS: [number, number][] = [
  [-0.22, -0.22],
  [0.22, -0.22],
  [-0.22, 0.22],
  [0.22, 0.22],
];
// LOD eşikleri (ortografik zoom = birim başına piksel)
const ITEMS_ZOOM = 22;
const ANIMALS_ZOOM = 34;

export function plotXZ(x: number, y: number): [number, number] {
  return [
    x * CELL + Math.floor(x / BLOCK) * ROAD - W / 2 + 0.5,
    y * CELL + Math.floor(y / BLOCK) * ROAD - D / 2 + 0.5,
  ];
}
/** Dikdörtgenin dünya merkezi ve boyutu (yolu geçmeyen bahçelerde arsa aralıkları dahil). */
function rectCenter(r: Rect): [number, number] {
  const [x1, z1] = plotXZ(r.x, r.y);
  const [x2, z2] = plotXZ(r.x + r.w - 1, r.y + r.h - 1);
  return [(x1 + x2) / 2, (z1 + z2) / 2];
}
function rectSize(r: Rect): [number, number] {
  const [x1, z1] = plotXZ(r.x, r.y);
  const [x2, z2] = plotXZ(r.x + r.w - 1, r.y + r.h - 1);
  return [x2 - x1 + 1, z2 - z1 + 1];
}
const useMine = () => {
  const ids = usePatili((s) => s.myGardenIds);
  return React.useMemo(() => new Set(ids), [ids]);
};

const COLORS = {
  empty: new THREE.Color('#a9d774'),
  owned: new THREE.Color('#6cb04a'),
  mine: new THREE.Color('#4f9c3a'),
  hover: new THREE.Color('#ffffff'),
  /** Parçası henüz yüklenmedi */
  pending: new THREE.Color('#d3dcc4'),
  /** Yönetim tarafından kilitlendi */
  locked: new THREE.Color('#a39a8c'),
};
const noRaycast = () => null;
const tmpM = new THREE.Matrix4();
const tmpM2 = new THREE.Matrix4();
const tmpL = new THREE.Matrix4(); // yalnızca partLocal yazar
const tmpS = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpV = new THREE.Vector3();
const ONE = new THREE.Vector3(1, 1, 1);
const tmpC = new THREE.Color();

function partLocal(p: Part, extraRot = 0): THREE.Matrix4 {
  tmpE.set((p.rot?.[0] ?? 0) + (p.anim === 'flap' ? extraRot : 0), (p.rot?.[1] ?? 0) + (p.anim === 'wag' ? extraRot : 0), p.rot?.[2] ?? 0);
  return tmpL.compose(tmpS.set(...p.pos), tmpQ.setFromEuler(tmpE), ONE);
}

// ---------------------------------------------------------------- Arsalar
function Plots({ reduced }: { reduced: boolean }) {
  const plots = usePatili((s) => s.plots);
  const mine = useMine();
  const donors = usePatili((s) => s.donors);
  const lastClaim = usePatili((s) => s.lastClaim);
  const selectGarden = usePatili((s) => s.selectGarden);
  const selectFreeAt = usePatili((s) => s.selectFreeAt);
  const setHoverPlot = usePatili((s) => s.setHoverPlot);
  const loaded = usePatili((s) => s.loadedChunks);
  const ref = React.useRef<THREE.InstancedMesh>(null);
  const hovered = React.useRef(-1);
  const light = usePatili((s) => s.lightMode);
  // Yuvarlatılmış kutu ~300 üçgen; 20.000 arsada 6M üçgen eder. Büyük haritada ve hafif modda düz kutu (12 üçgen).
  const simple = light || plots.length > 8000;
  const geo = React.useMemo(() => (simple ? new THREE.BoxGeometry(0.96, PLOT_H, 0.96) : new RoundedBoxGeometry(1, PLOT_H, 1, 2, 0.07)), [simple]);
  const mat = React.useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.95 }), []);

  const baseColor = React.useCallback(
    (p: Plot) =>
      !loaded[chunkKeyOf(p)] ? COLORS.pending : p.locked ? COLORS.locked : p.ownerId === null ? COLORS.empty : mine.has(p.ownerId) ? COLORS.mine : COLORS.owned,
    [mine, loaded],
  );
  const writePlot = React.useCallback(
    (id: number, lift: number, color: THREE.Color) => {
      const mesh = ref.current;
      const p = plots[id];
      if (!mesh || !p) return;
      const [x, z] = plotXZ(p.x, p.y);
      mesh.setMatrixAt(id, tmpM.makeTranslation(x, PLOT_H / 2 + lift, z));
      mesh.setColorAt(id, color);
    },
    [plots],
  );

  React.useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    plots.forEach((p) => writePlot(p.id, 0, baseColor(p)));
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [plots, baseColor, writePlot, geo]);

  const setHover = (id: number) => {
    const mesh = ref.current;
    if (!mesh || id === hovered.current) return;
    const prev = hovered.current;
    if (prev >= 0) writePlot(prev, 0, baseColor(plots[prev]!));
    hovered.current = id;
    setHoverPlot(id >= 0 ? id : null);
    if (id >= 0) writePlot(id, 0.12, tmpC.copy(baseColor(plots[id]!)).lerp(COLORS.hover, 0.28));
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    document.body.style.cursor = id >= 0 ? 'pointer' : '';
  };

  // Yeni sahiplenilen bahçede çimen dalga gibi (sol üstten çapraz) renk değiştirir
  useFrame(() => {
    const mesh = ref.current;
    const garden = lastClaim ? donors[lastClaim.gardenId] : undefined;
    if (!mesh || !lastClaim || !garden || reduced) return;
    const t = (Date.now() - lastClaim.at) / 1400;
    if (t > 1.3) return;
    gardenPlotIds(garden).forEach((id) => {
      const p = plots[id]!;
      const delay = ((p.x - garden.x) + (p.y - garden.y)) * 0.12;
      const k = THREE.MathUtils.clamp(t * 1.8 - delay, 0, 1);
      const wave = Math.sin(THREE.MathUtils.clamp(t - delay * 0.5, 0, 1) * Math.PI) * 0.12;
      writePlot(id, wave, tmpC.copy(COLORS.empty).lerp(COLORS.mine, k));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  if (plots.length === 0) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[geo, mat, plots.length]}
      receiveShadow
      onPointerMove={(e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        setHover(e.instanceId ?? -1);
      }}
      onPointerOut={() => setHover(-1)}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (e.delta > 6 || e.instanceId === undefined) return; // sürükleme tıklama sayılmaz
        const p = plots[e.instanceId]!;
        if (!loaded[chunkKeyOf(p)] || p.locked) return;
        if (p.ownerId) selectGarden(p.ownerId);
        else selectFreeAt(p.x, p.y);
      }}
    />
  );
}

// ---------------------------------------------------------------- Bileşenler (tür başına instancing)
function PartInstances({ part, positions }: { part: Part; positions: [number, number][] }) {
  const ref = React.useRef<THREE.InstancedMesh>(null);
  React.useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const local = partLocal(part).clone();
    positions.forEach(([x, z], i) => {
      mesh.setMatrixAt(i, tmpM.makeTranslation(x, PLOT_H, z).multiply(local));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [part, positions]);
  if (positions.length === 0) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[partGeometry(part), partMaterial(part.color), positions.length]}
      castShadow
      raycast={noRaycast}
    />
  );
}

function ItemsInstanced({ groupRef }: { groupRef: React.RefObject<THREE.Group | null> }) {
  const plots = usePatili((s) => s.plots);
  const mine = useMine();
  const byType = React.useMemo(() => {
    const map: Record<string, [number, number][]> = {};
    for (const p of plots) {
      if (p.ownerId && mine.has(p.ownerId)) continue; // kendi bahçeler ayrı, animasyonlu
      const [x, z] = plotXZ(p.x, p.y);
      p.items.forEach((c, slot) => {
        (map[c] ??= []).push([x + SLOTS[slot]![0], z + SLOTS[slot]![1]]);
      });
    }
    return map;
  }, [plots, mine]);
  return (
    <group ref={groupRef}>
      {PLOT_COMPONENTS.map((c) =>
        MODEL_PARTS[c.id].map((part, i) => (
          <PartInstances key={`${c.id}-${i}-${byType[c.id]?.length ?? 0}`} part={part} positions={byType[c.id] ?? []} />
        )),
      )}
    </group>
  );
}

// ---------------------------------------------------------------- Hayvanlar (tür başına instancing)
interface Wanderer {
  cx: number;
  cz: number;
  /** dolaşma yarıçapı: bahçenin yarı boyutu kadar */
  rx: number;
  rz: number;
  seed: number;
}

function animalPose(species: AnimalId, w: Wanderer, t: number) {
  const speed = species === 'ari' ? 1.6 : species === 'kus' ? 0.5 : 0.35;
  const a = t * speed + w.seed * 10;
  const x = w.cx + Math.sin(a) * w.rx;
  const z = w.cz + Math.sin(a * 1.7 + w.seed) * w.rz;
  const heading = Math.atan2(Math.cos(a) * w.rx, Math.cos(a * 1.7 + w.seed) * w.rz * 1.7);
  let y = PLOT_H;
  let squash = 1;
  if (species === 'kus') y += Math.abs(Math.sin(t * 7 + w.seed * 5)) * 0.1;
  if (species === 'ari') y += 0.45 + Math.sin(t * 5 + w.seed) * 0.08;
  if (species === 'kedi') squash = Math.sin(t * 0.4 + w.seed * 3) > 0.6 ? 0.55 : 1; // arada uzanır
  const anim = species === 'kopek' || species === 'kedi' ? Math.sin(t * (species === 'kopek' ? 16 : 3) + w.seed) * 0.6 : Math.sin(t * 30) * 0.7;
  return { x, y, z, heading, squash, anim };
}

function SpeciesInstances({ species, list, reduced, visibleRef }: { species: AnimalId; list: Wanderer[]; reduced: boolean; visibleRef: React.RefObject<THREE.Group | null> }) {
  const parts = ANIMAL_PARTS[species];
  const refs = React.useRef<(THREE.InstancedMesh | null)[]>([]);
  useFrame(({ clock }) => {
    if (!visibleRef.current?.visible) return; // LOD: uzaktayken hesaplama yok
    const t = reduced ? 0 : clock.elapsedTime;
    list.forEach((w, i) => {
      const pose = animalPose(species, w, t);
      tmpE.set(0, pose.heading, 0);
      tmpM.compose(tmpV.set(pose.x, pose.y, pose.z), tmpQ.setFromEuler(tmpE), tmpS.set(1, pose.squash, 1));
      parts.forEach((p, j) => {
        const mesh = refs.current[j];
        if (mesh) mesh.setMatrixAt(i, tmpM2.multiplyMatrices(tmpM, partLocal(p, pose.anim)));
      });
    });
    refs.current.forEach((m) => {
      if (m) m.instanceMatrix.needsUpdate = true;
    });
  });
  if (list.length === 0) return null;
  return (
    <>
      {parts.map((p, j) => (
        <instancedMesh
          key={`${j}-${list.length}`}
          ref={(m) => {
            refs.current[j] = m;
          }}
          args={[partGeometry(p), partMaterial(p.color), list.length]}
          raycast={noRaycast}
          frustumCulled={false}
        />
      ))}
    </>
  );
}

function AnimalsInstanced({ groupRef, reduced }: { groupRef: React.RefObject<THREE.Group | null>; reduced: boolean }) {
  const plots = usePatili((s) => s.plots);
  const donors = usePatili((s) => s.donors);
  const mine = useMine();
  const bySpecies = React.useMemo(() => {
    const map: Record<string, Wanderer[]> = {};
    for (const d of Object.values(donors)) {
      if (mine.has(d.id)) continue;
      const [cx, cz] = rectCenter(d);
      const [sx, sz] = rectSize(d);
      const seed0 = (d.y * GRID_COLS + d.x) * 0.137;
      animalsFor(gardenItems(plots, d)).forEach((s, k) =>
        (map[s] ??= []).push({ cx, cz, rx: sx / 2 - 0.25, rz: sz / 2 - 0.2, seed: (seed0 + k * 0.31) % 1 }),
      );
    }
    return map;
  }, [plots, donors, mine]);
  return (
    <group ref={groupRef}>
      {(Object.keys(ANIMAL_PARTS) as AnimalId[]).map((s) => (
        <SpeciesInstances key={s} species={s} list={bySpecies[s] ?? []} reduced={reduced} visibleRef={groupRef} />
      ))}
    </group>
  );
}

// ---------------------------------------------------------------- Kendi bahçem (tekil, animasyonlu)
export function DropItem({ parts, x, z, animate }: { parts: Part[]; x: number; z: number; animate: boolean }) {
  const ref = React.useRef<THREE.Group>(null);
  const dust = React.useRef<THREE.Group>(null);
  const start = React.useRef(animate ? performance.now() : 0);
  const dustMat = React.useMemo(() => new THREE.MeshStandardMaterial({ color: '#c9a36b', transparent: true, flatShading: true }), []);
  useFrame(() => {
    const g = ref.current;
    if (!g || !start.current) return;
    const t = (performance.now() - start.current) / 900;
    if (t >= 1.4) {
      g.position.y = PLOT_H;
      g.scale.set(1, 1, 1);
      if (dust.current) dust.current.visible = false;
      start.current = 0;
      return;
    }
    const fall = 0.5;
    if (t < fall) {
      const u = t / fall;
      g.position.y = PLOT_H + 2.2 * (1 - u * u); // yukarıdan düşer
      g.scale.set(0.9, 1.15, 0.9);
    } else {
      const u = Math.min(1, (t - fall) / 0.5);
      const s = Math.sin(u * Math.PI) * (1 - u);
      g.position.y = PLOT_H + Math.abs(Math.sin(u * Math.PI * 2)) * 0.12 * (1 - u);
      g.scale.set(1 + 0.25 * s, 1 - 0.35 * s, 1 + 0.25 * s); // squash & stretch
      if (dust.current) {
        dust.current.visible = true;
        const d = Math.min(1, (t - fall) / 0.9);
        dust.current.children.forEach((c, i) => {
          const ang = (i / 8) * Math.PI * 2;
          c.position.set(Math.cos(ang) * 0.35 * d, 0.05 + Math.sin(d * Math.PI) * 0.15, Math.sin(ang) * 0.35 * d);
        });
        dustMat.opacity = 1 - d;
      }
    }
  });
  return (
    <group position={[x, 0, z]}>
      <group ref={ref} position={[0, animate ? PLOT_H + 2.2 : PLOT_H, 0]}>
        <PartsModel parts={parts} />
      </group>
      <group ref={dust} position={[0, PLOT_H, 0]} visible={false}>
        {Array.from({ length: 8 }, (_, i) => (
          <mesh key={i} material={dustMat} raycast={noRaycast}>
            <boxGeometry args={[0.05, 0.03, 0.05]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

export function WalkingAnimal({ species, cx, cz, rx = 0.75, rz = 0.28, roadX, arrivedAt, reduced }: { species: AnimalId; cx: number; cz: number; rx?: number; rz?: number; roadX: number; arrivedAt: number; reduced: boolean }) {
  const ref = React.useRef<THREE.Group>(null);
  const partRefs = React.useRef<(THREE.Mesh | null)[]>([]);
  const parts = ANIMAL_PARTS[species];
  const seed = React.useMemo(() => Math.random(), []);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const t = reduced ? 0 : clock.elapsedTime;
    const walk = reduced ? 1 : Math.min(1, (performance.now() - arrivedAt) / 2200);
    const pose = animalPose(species, { cx, cz, rx, rz, seed }, t);
    if (walk < 1) {
      // yolun ucundan yürüyerek gelir
      const e = 1 - (1 - walk) * (1 - walk);
      g.position.set(roadX + (pose.x - roadX) * e, pose.y + Math.abs(Math.sin(walk * 18)) * 0.04, cz + (pose.z - cz) * e);
      g.rotation.y = Math.sign(pose.x - roadX) * Math.PI / 2;
    } else {
      g.position.set(pose.x, pose.y, pose.z);
      g.rotation.y = pose.heading;
    }
    g.scale.y = pose.squash;
    parts.forEach((p, i) => {
      const m = partRefs.current[i];
      if (!m || !p.anim) return;
      if (p.anim === 'wag') m.rotation.y = (p.rot?.[1] ?? 0) + pose.anim;
      else m.rotation.x = (p.rot?.[0] ?? 0) + pose.anim;
    });
  });
  return (
    <group ref={ref} position={[roadX, PLOT_H, cz]}>
      {parts.map((p, i) => (
        <mesh
          key={i}
          ref={(m) => {
            partRefs.current[i] = m;
          }}
          geometry={partGeometry(p)}
          material={partMaterial(p.color)}
          position={p.pos}
          rotation={p.rot}
          castShadow
          raycast={noRaycast}
        />
      ))}
    </group>
  );
}

function Confetti({ x, z, at }: { x: number; z: number; at: number }) {
  const ref = React.useRef<THREE.InstancedMesh>(null);
  const seeds = React.useMemo(
    () => Array.from({ length: 36 }, () => [Math.random() * 2 - 1, Math.random() * 2 - 1, 1.5 + Math.random() * 1.5, Math.random() * 6] as const),
    [],
  );
  const mat = React.useMemo(() => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }), []);
  const colors = ['#6cb04a', '#9fd36a', '#FF7A1A', '#f6c343'];
  React.useLayoutEffect(() => {
    seeds.forEach((_, i) => ref.current?.setColorAt(i, tmpC.set(colors[i % colors.length]!)));
    if (ref.current?.instanceColor) ref.current.instanceColor.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seeds]);
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = (Date.now() - at) / 1000;
    mesh.visible = t < 1.8;
    if (!mesh.visible) return;
    seeds.forEach(([vx, vz, vy, spin], i) => {
      tmpE.set(t * spin, t * spin * 0.7, 0);
      mesh.setMatrixAt(i, tmpM.compose(tmpV.set(x + vx * t * 0.9, PLOT_H + vy * t - 2.2 * t * t, z + vz * t * 0.6), tmpQ.setFromEuler(tmpE), ONE));
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, mat, seeds.length]} raycast={noRaycast} frustumCulled={false}>
      <planeGeometry args={[0.09, 0.05]} />
    </instancedMesh>
  );
}

/** Kanıt yüklenmiş bahçenin üstünde teşekkür rozeti; kanıt yeni geldiyse zıplayarak çıkar, kalpler uçar. */
function ThankYouBadge({ rect, fresh, reduced }: { rect: Rect; fresh: boolean; reduced: boolean }) {
  const [cx, cz] = rectCenter(rect);
  const animate = fresh && !reduced;
  return (
    <Html position={[cx, 1.6, cz]} center zIndexRange={[15, 0]} style={{ pointerEvents: 'none' }}>
      <div className={`relative whitespace-nowrap rounded-full bg-[#fff4d6] px-2.5 py-1 text-xs font-bold text-[#5c3d00] shadow-md ${animate ? 'patili-pop' : ''}`} style={{ fontFamily: 'var(--font-fredoka)' }}>
        💛 {t.timeline.badge}
        {animate
          ? [0, 1, 2].map((i) => (
              <span key={i} aria-hidden="true" className="patili-heart absolute left-1/2 top-0" style={{ animationDelay: `${i * 0.25}s`, marginLeft: `${(i - 1) * 14}px` }}>
                ❤
              </span>
            ))
          : null}
      </div>
    </Html>
  );
}

function MyGardenLive({ garden, reduced }: { garden: Rect & { id: string; timeline: { step: string }[] }; reduced: boolean }) {
  const plots = usePatili((s) => s.plots);
  const lastPlace = usePatili((s) => s.lastPlace);
  const lastClaim = usePatili((s) => s.lastClaim);
  const lastProof = usePatili((s) => s.lastProof);
  const arrivals = React.useRef(new Map<string, number>());
  const ids = gardenPlotIds(garden);
  const hasProof = garden.timeline.some((e) => e.step === 'proof');
  const freshProof = Boolean(lastProof && lastProof.gardenId === garden.id && Date.now() - lastProof.at < 4000);
  const [cx, cz] = rectCenter(garden);
  const [sx, sz] = rectSize(garden);
  const roadX = plotXZ(Math.floor(garden.x / BLOCK) * BLOCK, 0)[0] - 0.5 - ROAD / 2; // mahallenin solundaki yol
  // Aynı türden birden fazla hayvan: anahtar tür + sıra
  const counts: Record<string, number> = {};
  const animals = animalsFor(gardenItems(plots, garden)).map((s) => ({ species: s, key: `${s}-${(counts[s] = (counts[s] ?? 0) + 1)}` }));
  for (const a of animals) if (!arrivals.current.has(a.key)) arrivals.current.set(a.key, reduced ? 0 : performance.now() + 600);
  for (const k of [...arrivals.current.keys()]) if (!animals.some((a) => a.key === k)) arrivals.current.delete(k);
  const fresh = lastPlace && Date.now() - lastPlace.at < 400 && !reduced ? lastPlace : null;
  return (
    <group>
      {ids.map((id) => {
        const p = plots[id]!;
        const [x, z] = plotXZ(p.x, p.y);
        return p.items.map((c, slot) => (
          <DropItem key={`${id}-${slot}-${c}`} parts={MODEL_PARTS[c]} x={x + SLOTS[slot]![0]} z={z + SLOTS[slot]![1]} animate={Boolean(fresh && fresh.plotId === id && fresh.slot === slot)} />
        ));
      })}
      {animals.map((a) => (
        <WalkingAnimal key={a.key} species={a.species} cx={cx} cz={cz} rx={sx / 2 - 0.25} rz={sz / 2 - 0.2} roadX={roadX} arrivedAt={arrivals.current.get(a.key)!} reduced={reduced} />
      ))}
      {lastClaim && lastClaim.gardenId === garden.id && !reduced ? <Confetti x={cx} z={cz} at={lastClaim.at} /> : null}
      {lastProof && lastProof.gardenId === garden.id && !reduced ? <Confetti x={cx} z={cz} at={lastProof.at} /> : null}
      {hasProof ? <ThankYouBadge rect={garden} fresh={freshProof} reduced={reduced} /> : null}
    </group>
  );
}

function MyGardens({ reduced }: { reduced: boolean }) {
  const ids = usePatili((s) => s.myGardenIds);
  const donors = usePatili((s) => s.donors);
  const plotsReady = usePatili((s) => s.plots.length > 0);
  if (!plotsReady) return null;
  return (
    <>
      {ids.map((id) => (donors[id] ? <MyGardenLive key={id} garden={donors[id]!} reduced={reduced} /> : null))}
    </>
  );
}

// ---------------------------------------------------------------- Hayalet önizleme (paket şekli imleci takip eder)
function Ghost() {
  const plots = usePatili((s) => s.plots);
  const hover = usePatili((s) => s.hoverPlot);
  const packageId = usePatili((s) => s.packageId);
  const selection = usePatili((s) => s.selection);
  const loadedChunks = usePatili((s) => s.loadedChunks);
  // Bir bahçe seçiliyken (panel o bahçeyi gösterirken) hayalet gizlenir
  if (hover === null || plots.length === 0 || selection?.kind === 'garden') return null;
  const p = plots[hover];
  if (!p) return null;
  const pkg = PACKAGE_BY_ID[packageId];
  const rect = { ...anchorAround(p.x, p.y, pkg.w, pkg.h), w: pkg.w, h: pkg.h };
  const ok = validatePlacement(plots, rect).ok && chunksFor(rect).every((k) => loadedChunks[k]);
  // Harita dışına taşan kısmı da göstermek için sınırlar kırpılmaz; renk kırmızı olur
  const [cx, cz] = rectCenter(rect);
  const [sx, sz] = rectSize(rect);
  // Açık dolgu + koyu çerçeve: yeşil hayalet yeşil çimende de seçilsin
  const fill = ok ? '#d6ffcf' : '#ffb3b3';
  const edge = partMaterial(ok ? '#138a36' : '#c0262d');
  const th = 0.09;
  const w = sx + 0.08;
  const d = sz + 0.08;
  return (
    <group position={[cx, 0, cz]}>
      <mesh position={[0, PLOT_H + 0.1, 0]} raycast={noRaycast} renderOrder={2}>
        <boxGeometry args={[sx, 0.16, sz]} />
        <meshBasicMaterial color={fill} transparent opacity={0.55} depthWrite={false} />
      </mesh>
      {(
        [
          [0, -d / 2, w, th],
          [0, d / 2, w, th],
          [-w / 2, 0, th, d],
          [w / 2, 0, th, d],
        ] as const
      ).map(([x, z, ex, ez], i) => (
        <mesh key={i} position={[x, PLOT_H + 0.04, z]} material={edge} raycast={noRaycast}>
          <boxGeometry args={[ex, 0.08, ez]} />
        </mesh>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------- Seçim çerçevesi + etiket
function Selection() {
  const plots = usePatili((s) => s.plots);
  const selection = usePatili((s) => s.selection);
  const packageId = usePatili((s) => s.packageId);
  const donors = usePatili((s) => s.donors);
  const mine = useMine();
  const ref = React.useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.position.y = PLOT_H + 0.03 + Math.sin(clock.elapsedTime * 3) * 0.02;
  });
  if (!selection || plots.length === 0) return null;
  const pkg = PACKAGE_BY_ID[packageId];
  const garden = selection.kind === 'garden' ? donors[selection.id] : undefined;
  const rect: Rect | undefined = garden ?? (selection.kind === 'free' ? { x: selection.x, y: selection.y, w: pkg.w, h: pkg.h } : undefined);
  if (!rect) return null;
  const [cx, cz] = rectCenter(rect);
  const [sx, sz] = rectSize(rect);
  const label = garden ? garden.name || t.scene.hiddenName : `${t.scene.freeArea} · ${pkg.name}`;
  const showThanks = Boolean(garden && !mine.has(garden.id) && garden.timeline.some((e) => e.step === 'proof'));
  const w = sx + 0.08;
  const d = sz + 0.08;
  const th = 0.07; // çerçeve kalınlığı
  const mat = partMaterial('#FF7A1A');
  return (
    <group position={[cx, 0, cz]}>
      <group ref={ref}>
        {(
          [
            [0, -d / 2, w, th],
            [0, d / 2, w, th],
            [-w / 2, 0, th, d],
            [w / 2, 0, th, d],
          ] as const
        ).map(([x, z, sx, sz], i) => (
          <mesh key={i} position={[x, 0, z]} material={mat} raycast={noRaycast}>
            <boxGeometry args={[sx, 0.06, sz]} />
          </mesh>
        ))}
      </group>
      <Html position={[0, 1.1, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
        <div className="whitespace-nowrap rounded-full bg-white px-3 py-1 text-sm font-bold text-[#2b2118] shadow-md" style={{ fontFamily: 'var(--font-fredoka)' }}>
          {label}
        </div>
      </Html>
      {showThanks && garden ? (
        <Html position={[0, 1.6, 0]} center zIndexRange={[15, 0]} style={{ pointerEvents: 'none', transform: 'translateY(-34px)' }}>
          <div className="whitespace-nowrap rounded-full bg-[#fff4d6] px-2.5 py-1 text-xs font-bold text-[#5c3d00] shadow-md" style={{ fontFamily: 'var(--font-fredoka)' }}>
            💛 {t.timeline.badge}
          </div>
        </Html>
      ) : null}
    </group>
  );
}

// ---------------------------------------------------------------- Kamera
const CAM_POS: [number, number, number] = [60, 60, 60];

export type ZoomCommand = { kind: 'in' | 'out' | 'all'; at: number } | null;

function CameraRig({ zoomCmd, reduced }: { zoomCmd: ZoomCommand; reduced: boolean }) {
  const controls = React.useRef<React.ComponentRef<typeof MapControls>>(null);
  const { camera, size } = useThree();
  const plots = usePatili((s) => s.plots);
  const flyTo = usePatili((s) => s.flyTo);
  const goal = React.useRef<{ target: THREE.Vector3 | null; zoom: number | null }>({ target: null, zoom: null });
  // Geniş ekranda (≥1024) sağ panel (~404px) haritanın üstünü kapatır: görünüm panelin soluna kaydırılır
  const panel = size.width >= 1024 ? 404 : 0;
  // İzometrik izdüşümde harita genişliği (W+D)/√2, yüksekliği ≈ (W+D)/√6 birim; kenarlarda pay bırakılır
  const fitZoom = Math.min((size.width - panel) / ((W + D) * 0.8), (size.height - 120) / ((W + D) * 0.46));
  React.useEffect(() => {
    const cam = camera as THREE.OrthographicCamera;
    if (panel) cam.setViewOffset(size.width, size.height, panel / 2, 0, size.width, size.height);
    else cam.clearViewOffset();
    cam.updateProjectionMatrix();
  }, [camera, size.width, size.height, panel]);

  React.useEffect(() => {
    if (!flyTo || plots.length === 0) return;
    const [x, z] = rectCenter(flyTo.rect);
    goal.current.target = new THREE.Vector3(x, 0, z);
    goal.current.zoom = Math.max((camera as THREE.OrthographicCamera).zoom, 55);
  }, [flyTo, plots, camera]);

  React.useEffect(() => {
    if (!zoomCmd) return;
    const cam = camera as THREE.OrthographicCamera;
    if (zoomCmd.kind === 'all') {
      goal.current = { target: new THREE.Vector3(0, 0, 0), zoom: fitZoom };
    } else {
      goal.current.zoom = THREE.MathUtils.clamp(cam.zoom * (zoomCmd.kind === 'in' ? 1.6 : 1 / 1.6), fitZoom * 0.8, 140);
    }
  }, [zoomCmd, camera, fitZoom]);

  // İlk açılış: tuval gerçek boyutunu öğrendikten sonraki ilk karede tüm köyü sığdır
  const fitted = React.useRef(false);

  useFrame((_, dt) => {
    const c = controls.current;
    const cam = camera as THREE.OrthographicCamera;
    if (!c) return;
    if (!fitted.current && size.width > 0 && size.height > 0) {
      fitted.current = true;
      cam.zoom = fitZoom;
      cam.updateProjectionMatrix();
    }
    const k = reduced ? 1 : 1 - Math.exp(-dt * 5);
    const g = goal.current;
    if (g.target) {
      const delta = tmpV.copy(g.target).sub(c.target).multiplyScalar(k);
      c.target.add(delta);
      cam.position.add(delta);
      if (c.target.distanceTo(g.target) < 0.01) g.target = null;
    }
    if (g.zoom !== null) {
      cam.zoom += (g.zoom - cam.zoom) * k;
      cam.updateProjectionMatrix();
      if (Math.abs(cam.zoom - g.zoom) < 0.05) g.zoom = null;
    }
    c.update();
  });

  return (
    <MapControls
      ref={controls}
      enableRotate={false}
      enableDamping={!reduced}
      dampingFactor={0.12}
      minZoom={fitZoom * 0.8}
      maxZoom={140}
      zoomSpeed={1.2}
      screenSpacePanning
      touches={{ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN }}
    />
  );
}

/** Kameranın gördüğü zemin bölgesindeki parçaları ister (kenar payıyla); yalnızca küme değişince. */
function ChunkLoader() {
  const ensureChunks = usePatili((s) => s.ensureChunks);
  const last = React.useRef('');
  const acc = React.useRef(0);
  const ndc = React.useMemo(() => new THREE.Vector3(), []);
  const ray = React.useMemo(() => new THREE.Ray(), []);
  const plane = React.useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const hit = React.useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }, dt) => {
    acc.current += dt;
    if (acc.current < 0.3 && last.current) return;
    acc.current = 0;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [nx, ny] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      // Ortografik kamera: ışın yakın düzlemdeki noktadan bakış yönünde
      ray.origin.copy(ndc.set(nx, ny, -1).unproject(camera));
      ray.direction.copy(ndc.set(nx, ny, 1).unproject(camera)).sub(ray.origin).normalize();
      if (!ray.intersectPlane(plane, hit)) continue;
      const [px, py] = worldToPlot(hit.x, hit.z);
      x0 = Math.min(x0, px);
      y0 = Math.min(y0, py);
      x1 = Math.max(x1, px);
      y1 = Math.max(y1, py);
    }
    if (!Number.isFinite(x0)) return;
    const pad = CHUNK / 2;
    const keys = chunksFor({ x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad + 1, h: y1 - y0 + 2 * pad + 1 });
    const sig = keys.join('|');
    if (sig === last.current) return;
    last.current = sig;
    void ensureChunks(keys);
  });
  return null;
}

/** ?olcum=1: çizim çağrısı, üçgen ve FPS ölçümlerini window.__patiliPerf'e yazar (performans raporu için). */
function PerfProbe() {
  const frames = React.useRef({ n: 0, t: 0 });
  const on = React.useMemo(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('olcum'), []);
  useFrame(({ gl }, dt) => {
    if (!on) return;
    const f = frames.current;
    f.n += 1;
    f.t += dt;
    const w = window as unknown as { __patiliPerf?: Record<string, number> };
    w.__patiliPerf = { ...(w.__patiliPerf ?? {}), calls: gl.info.render.calls, triangles: gl.info.render.triangles, frames: f.n, seconds: f.t, fps: f.n / Math.max(f.t, 0.001) };
  });
  return null;
}

/** LOD: zoom'a göre bileşen/hayvan katmanlarını açıp kapar (yeniden render yok). */
function LodSwitch({ items, animals }: { items: React.RefObject<THREE.Group | null>; animals: React.RefObject<THREE.Group | null> }) {
  useFrame(({ camera }) => {
    const z = (camera as THREE.OrthographicCamera).zoom;
    if (items.current) items.current.visible = z > ITEMS_ZOOM;
    if (animals.current) animals.current.visible = z > ANIMALS_ZOOM;
  });
  return null;
}

export function VillageScene({ evening, reduced, zoomCmd, paused = false, onReady }: { evening: boolean; reduced: boolean; zoomCmd: ZoomCommand; paused?: boolean; onReady?: () => void }) {
  const itemsRef = React.useRef<THREE.Group>(null);
  const animalsRef = React.useRef<THREE.Group>(null);
  const light = usePatili((s) => s.lightMode);
  const setLightMode = usePatili((s) => s.setLightMode);
  syncWorld();
  // Hafif mod: gölge yok, DPR 1, parçacıklar (konfeti) kapalı — azaltılmış hareketle aynı yoldan
  const calm = reduced || light;
  return (
    <Canvas
      frameloop={paused ? 'never' : 'always'}
      shadows={!light}
      dpr={light ? 1 : [1, 2]}
      gl={{ antialias: !light, powerPreference: 'high-performance' }}
      onCreated={() => onReady?.()}
      onPointerMissed={() => (document.body.style.cursor = '')}
    >
      {/* Ortalama FPS 30'un altına düşerse otomatik hafif mod */}
      <PerformanceMonitor bounds={() => [30, 1000]} onDecline={() => !usePatili.getState().lightMode && setLightMode(true, 'auto-fps')} />
      <color attach="background" args={[evening ? '#f0b58c' : '#cfe7f5']} />
      <OrthographicCamera makeDefault position={CAM_POS} near={-500} far={500} />
      <hemisphereLight args={[evening ? '#ffd7b0' : '#e8f4ff', '#6b8f4a', evening ? 0.8 : 1.1]} />
      <directionalLight
        position={evening ? [-40, 25, 30] : [30, 60, 25]}
        intensity={evening ? 1.6 : 2.4}
        color={evening ? '#ffb27a' : '#fff1d6'}
        castShadow={!light}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-60}
        shadow-camera-right={60}
        shadow-camera-top={60}
        shadow-camera-bottom={-60}
        shadow-bias={-0.0005}
      />
      {/* toprak yollar: arsaların altındaki zemin */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow raycast={noRaycast}>
        <planeGeometry args={[W + 3, D + 3]} />
        <meshStandardMaterial color="#d9c39a" roughness={1} />
      </mesh>
      <Plots reduced={calm} />
      <ItemsInstanced groupRef={itemsRef} />
      <AnimalsInstanced groupRef={animalsRef} reduced={reduced} />
      <MyGardens reduced={calm} />
      <ChunkLoader />
      <PerfProbe />
      <Ghost />
      <Selection />
      <LodSwitch items={itemsRef} animals={animalsRef} />
      <CameraRig zoomCmd={zoomCmd} reduced={reduced} />
      {/* FPS/ms paneli yalnızca geliştirmede; production derlemesinde bu dal tamamen atılır */}
      {process.env.NODE_ENV === 'development' && !paused ? (
        <>
          <Stats className="patili-stats" />
          <Perf position="bottom-left" minimal />
        </>
      ) : null}
    </Canvas>
  );
}
