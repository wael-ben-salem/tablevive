import { useEffect, useLayoutEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Layout } from '../domain/layout';

/** Distance qui fait tenir toute la salle dans la vue. */
function home(l: Layout, cam: THREE.PerspectiveCamera, top: boolean) {
  const v = Math.tan((cam.fov * Math.PI) / 360), h = v * cam.aspect;
  if (top) return new THREE.Vector3(0, Math.max((l.d / 2 + 1) / v, (l.w / 2 + 1) / h), 0.01);
  const r = Math.max((l.w / 2 + 0.6) / h + l.d * 0.34, ((l.d / 2 + 0.6) / v) * 0.92); return new THREE.Vector3(Math.sin(0.3) * 0.72, 0.72, Math.cos(0.3) * 0.72).multiplyScalar(r);
}
export function Orbit({ l, enabled = true, top = false }: { l: Layout; enabled?: boolean; top?: boolean }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera, el = useThree((s) => s.gl.domElement), invalidate = useThree((s) => s.invalidate), size = useThree((s) => s.size), ctl = useRef<OrbitControls | null>(null), moved = useRef(false), ratio = Math.round((size.width / size.height) * 4);
  useEffect(() => { const c = new OrbitControls(camera, el); ctl.current = c; c.enableDamping = false; c.maxPolarAngle = 1.45; c.minDistance = 3; c.maxDistance = 70; c.addEventListener('start', () => { moved.current = true; }); c.addEventListener('change', () => invalidate()); return () => c.dispose(); }, [camera, el, invalidate]);
  useLayoutEffect(() => { moved.current = false; }, [top]);
  useEffect(() => { if (moved.current) return; camera.fov = 42; camera.updateProjectionMatrix(); camera.position.copy(home(l, camera, top)); ctl.current?.target.set(0, 0, top ? 0 : 0.3); ctl.current?.update(); invalidate(); }, [camera, l.w, l.d, top, ratio, invalidate]);
  useEffect(() => { if (ctl.current) ctl.current.enabled = enabled; }, [enabled]);
  return null;
}
