'use client';

import * as React from 'react';
import * as THREE from 'three';

import type { AnimalId, ComponentId } from '@/lib/patili/config';

/** Low-poly parça: yalnızca primitifler (dış asset yok). Konumlar bir arsa yuvasının merkezine göredir. */
export interface Part {
  geo: 'box' | 'cone' | 'cyl' | 'sphere';
  args: number[];
  pos: [number, number, number];
  rot?: [number, number, number];
  color: string;
  /** Hayvan parçası animasyonu: kuyruk sallama / kanat çırpma */
  anim?: 'wag' | 'flap';
}

// Yeni bileşen eklerken buraya parçalarını yaz (config.ts'teki id ile aynı anahtar)
export const MODEL_PARTS: Record<ComponentId, Part[]> = {
  kulube: [
    { geo: 'box', args: [0.34, 0.22, 0.3], pos: [0, 0.11, 0], color: '#c08552' },
    { geo: 'cone', args: [0.27, 0.17, 4], pos: [0, 0.305, 0], rot: [0, Math.PI / 4, 0], color: '#d9534f' },
    { geo: 'box', args: [0.1, 0.12, 0.02], pos: [0, 0.07, 0.151], color: '#4a3424' },
  ],
  kedievi: [
    { geo: 'box', args: [0.24, 0.22, 0.24], pos: [0, 0.11, 0], color: '#f2a7b9' },
    { geo: 'cone', args: [0.2, 0.16, 4], pos: [0, 0.3, 0], rot: [0, Math.PI / 4, 0], color: '#3aa6a6' },
    { geo: 'cyl', args: [0.045, 0.045, 0.02, 10], pos: [0, 0.1, 0.121], rot: [Math.PI / 2, 0, 0], color: '#4a3424' },
  ],
  mama: [
    { geo: 'cyl', args: [0.13, 0.1, 0.07, 10], pos: [0, 0.035, 0], color: '#FF7A1A' },
    { geo: 'sphere', args: [0.09, 8, 6], pos: [0, 0.07, 0], color: '#8a5a32' },
  ],
  su: [
    { geo: 'cyl', args: [0.12, 0.1, 0.07, 10], pos: [0, 0.035, 0], color: '#3f83c4' },
    { geo: 'cyl', args: [0.1, 0.1, 0.01, 10], pos: [0, 0.071, 0], color: '#9fd3f5' },
  ],
  agac: [
    { geo: 'cyl', args: [0.04, 0.05, 0.22, 6], pos: [0, 0.11, 0], color: '#7a5233' },
    { geo: 'cone', args: [0.2, 0.36, 6], pos: [0, 0.4, 0], color: '#3f9c4a' },
    { geo: 'cone', args: [0.15, 0.24, 6], pos: [0, 0.58, 0], color: '#56b360' },
  ],
  yemlik: [
    { geo: 'cyl', args: [0.025, 0.025, 0.32, 6], pos: [0, 0.16, 0], color: '#7a5233' },
    { geo: 'box', args: [0.2, 0.03, 0.2], pos: [0, 0.33, 0], color: '#c08552' },
    { geo: 'cone', args: [0.17, 0.1, 4], pos: [0, 0.42, 0], rot: [0, Math.PI / 4, 0], color: '#e8b04a' },
  ],
  cicek: [
    { geo: 'box', args: [0.32, 0.06, 0.32], pos: [0, 0.03, 0], color: '#8a5a32' },
    { geo: 'sphere', args: [0.05, 6, 4], pos: [-0.08, 0.1, -0.06], color: '#ef5b6b' },
    { geo: 'sphere', args: [0.05, 6, 4], pos: [0.08, 0.1, -0.02], color: '#f6c343' },
    { geo: 'sphere', args: [0.05, 6, 4], pos: [0, 0.1, 0.09], color: '#ffffff' },
  ],
  asi: [
    { geo: 'cone', args: [0.24, 0.32, 4], pos: [0, 0.16, 0], rot: [0, Math.PI / 4, 0], color: '#f4f1ea' },
    { geo: 'box', args: [0.1, 0.03, 0.02], pos: [0, 0.2, 0.13], color: '#d9534f' },
    { geo: 'box', args: [0.03, 0.1, 0.02], pos: [0, 0.2, 0.13], color: '#d9534f' },
  ],
};

// Yeni hayvan eklerken buraya gövdesini yaz (config.ts'teki ANIMAL_RULES id'si ile)
export const ANIMAL_PARTS: Record<AnimalId, Part[]> = {
  kopek: [
    { geo: 'box', args: [0.1, 0.1, 0.22], pos: [0, 0.11, 0], color: '#c8955b' },
    { geo: 'box', args: [0.1, 0.1, 0.1], pos: [0, 0.18, 0.13], color: '#d6a774' },
    { geo: 'box', args: [0.025, 0.025, 0.1], pos: [0, 0.16, -0.14], rot: [0.6, 0, 0], color: '#c8955b', anim: 'wag' },
    { geo: 'box', args: [0.09, 0.06, 0.18], pos: [0, 0.03, 0], color: '#a8784a' },
  ],
  kedi: [
    { geo: 'box', args: [0.08, 0.08, 0.17], pos: [0, 0.07, 0], color: '#8d8d8d' },
    { geo: 'sphere', args: [0.055, 6, 5], pos: [0, 0.12, 0.1], color: '#9c9c9c' },
    { geo: 'cone', args: [0.02, 0.04, 3], pos: [-0.025, 0.18, 0.1], color: '#8d8d8d' },
    { geo: 'cone', args: [0.02, 0.04, 3], pos: [0.025, 0.18, 0.1], color: '#8d8d8d' },
    { geo: 'cyl', args: [0.012, 0.012, 0.12, 4], pos: [0, 0.14, -0.1], rot: [-0.4, 0, 0], color: '#8d8d8d', anim: 'wag' },
  ],
  kus: [
    { geo: 'sphere', args: [0.05, 6, 5], pos: [0, 0.06, 0], color: '#4a90e2' },
    { geo: 'cone', args: [0.015, 0.04, 4], pos: [0, 0.07, 0.055], rot: [Math.PI / 2, 0, 0], color: '#FF7A1A' },
    { geo: 'box', args: [0.07, 0.01, 0.04], pos: [0, 0.07, 0], color: '#2f6fb8', anim: 'flap' },
  ],
  ari: [
    { geo: 'sphere', args: [0.035, 6, 4], pos: [0, 0, 0], color: '#f6c343' },
    { geo: 'box', args: [0.072, 0.012, 0.02], pos: [0, 0, 0], color: '#2b2b2b' },
    { geo: 'box', args: [0.07, 0.004, 0.03], pos: [0, 0.03, 0], color: '#ffffff', anim: 'flap' },
  ],
};

const geoCache = new Map<string, THREE.BufferGeometry>();
export function partGeometry(p: Part): THREE.BufferGeometry {
  const key = `${p.geo}:${p.args.join(',')}`;
  let g = geoCache.get(key);
  if (!g) {
    const a = p.args;
    g =
      p.geo === 'box'
        ? new THREE.BoxGeometry(a[0], a[1], a[2])
        : p.geo === 'cone'
          ? new THREE.ConeGeometry(a[0], a[1], a[2] ?? 6)
          : p.geo === 'cyl'
            ? new THREE.CylinderGeometry(a[0], a[1], a[2], a[3] ?? 8)
            : new THREE.SphereGeometry(a[0], a[1] ?? 8, a[2] ?? 6);
    geoCache.set(key, g);
  }
  return g;
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();
export function partMaterial(color: string): THREE.MeshStandardMaterial {
  let m = matCache.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85 });
    matCache.set(color, m);
  }
  return m;
}

/** Tekil model (paletteki önizleme, kendi bahçedeki animasyonlu bileşenler). */
export function PartsModel({ parts }: { parts: Part[] }) {
  return (
    <group>
      {parts.map((p, i) => (
        <mesh
          key={i}
          geometry={partGeometry(p)}
          material={partMaterial(p.color)}
          position={p.pos}
          rotation={p.rot}
          castShadow
        />
      ))}
    </group>
  );
}
