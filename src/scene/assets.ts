import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const G = {
  box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(1, 1, 1, 28), ball: new THREE.SphereGeometry(1, 20, 14),
  hair: new THREE.SphereGeometry(1, 20, 10, 0, 7, 0, 1.75), body: new THREE.CapsuleGeometry(0.2, 0.32, 5, 14),
  ring: new THREE.RingGeometry(0.93, 1, 64), disc: new THREE.CircleGeometry(0.93, 48), thin: new THREE.RingGeometry(1.04, 1.085, 64),
};
const part = (x: number, y: number, z: number, w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
export const chairWood = mergeGeometries([part(0, 0.44, 0, 0.42, 0.05, 0.42), part(0, 0.75, -0.2, 0.42, 0.34, 0.04)])!;
export const chairLegs = mergeGeometries([part(-0.18, 0.22, 0.19, 0.035, 0.44, 0.035), part(0.18, 0.22, 0.19, 0.035, 0.44, 0.035), part(-0.18, 0.45, -0.19, 0.035, 0.9, 0.035), part(0.18, 0.45, -0.19, 0.035, 0.9, 0.035)])!;
const mats = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: string, roughness = 0.8) { const k = color + roughness; let m = mats.get(k); if (!m) mats.set(k, (m = new THREE.MeshStandardMaterial({ color, roughness }))); return m; }

function texture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
export const wood = texture(512, 512, (c) => {
  const k = ['#8a6243', '#94694a', '#7f593c', '#9a7050'];
  for (let i = 0; i < 8; i++) { const o = (i * 197) % 512; for (const s of [0, 1]) { const x = (o + s * 256) % 512; c.fillStyle = k[(i * 3 + s) % 4]; c.fillRect(x, i * 64, 256, 63); c.fillRect(x - 512, i * 64, 256, 63); } c.fillStyle = '#0002'; for (let j = 0; j < 5; j++) c.fillRect(0, i * 64 + 9 + j * 11, 512, 1); }
});
wood.wrapS = wood.wrapT = THREE.RepeatWrapping; wood.anisotropy = 8;
const mosaic = texture(6, 6, (c) => { const k = ['#c59a7e', '#8f6c58', '#dcb698', '#a98470', '#6f5547']; for (let i = 0; i < 36; i++) { c.fillStyle = k[(i * i * 3 + i * 7 + ((i / 6) | 0)) % 5]; c.fillRect(i % 6, (i / 6) | 0, 1, 1); } });
mosaic.magFilter = THREE.NearestFilter;
export const blurMaterial = new THREE.SpriteMaterial({ map: mosaic, toneMapped: false });
export const COLORS = { free: '#3fdc96', busy: '#ff4f5a', dirty: '#ffab45', first: '#ffe584' } as const;
