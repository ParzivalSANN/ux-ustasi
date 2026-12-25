'use client';

import * as THREE from 'three';

import { MODEL_PARTS, partGeometry, partMaterial } from '@/components/patili/models';
import { PLOT_COMPONENTS, type ComponentId } from '@/lib/patili/config';

import { SPRITE_FRAMES } from '@/lib/patili/config';
export { SPRITE_FRAMES };
const SIZE = 96;
let cache: Record<string, string> | null = null;

/**
 * Palet önizlemeleri: her bileşen tek seferlik bir renderer'la 24 açıdan çizilip yatay şeride dökülür,
 * dönüş CSS ile oynatılır. Böylece sayfada ana sahne dışında WebGL bağlamı kalmaz (telefonlarda bağlam sınırı var).
 */
export function getPreviewSprites(): Record<ComponentId, string> {
  if (cache) return cache as Record<ComponentId, string>;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE);
  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight('#ffffff', 1.4));
  const sun = new THREE.DirectionalLight('#fff1d6', 2.2);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const cam = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.1, 20);
  cam.position.set(2, 1.6, 2);
  cam.lookAt(0, 0.2, 0);

  const strip = document.createElement('canvas');
  strip.width = SIZE * SPRITE_FRAMES;
  strip.height = SIZE;
  const ctx = strip.getContext('2d')!;
  const result: Record<string, string> = {};

  for (const c of PLOT_COMPONENTS) {
    const group = new THREE.Group();
    for (const p of MODEL_PARTS[c.id]) {
      const mesh = new THREE.Mesh(partGeometry(p), partMaterial(p.color));
      mesh.position.set(...p.pos);
      if (p.rot) mesh.rotation.set(...p.rot);
      group.add(mesh);
    }
    scene.add(group);
    ctx.clearRect(0, 0, strip.width, strip.height);
    for (let f = 0; f < SPRITE_FRAMES; f += 1) {
      group.rotation.y = (f / SPRITE_FRAMES) * Math.PI * 2;
      renderer.render(scene, cam);
      ctx.drawImage(renderer.domElement, f * SIZE, 0);
    }
    result[c.id] = strip.toDataURL('image/png');
    scene.remove(group);
  }
  renderer.dispose();
  renderer.forceContextLoss();
  cache = result;
  return result as Record<ComponentId, string>;
}
