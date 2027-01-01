import { useEffect, useRef, useState } from 'react';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { doorPoints, haloRadius, rad, type Layout } from '../domain/layout';
import { CAMERA_FOV } from '../domain/checks';
import { change, checkpoint, moveTo, select, target, useEditor, type Pick } from '../store/editor';
import { G } from './assets';
import { CameraModel, ItemModel, Lights, Placed, Room, TableModel } from './Furniture';
import { Orbit } from './Orbit';

const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function Ring({ r, color }: { r: number; color: string }) { return <mesh geometry={G.ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} scale={[r, r, 1]}><meshBasicMaterial color={color} toneMapped={false} /></mesh>; }

function Plan({ l, bad, seen }: { l: Layout; bad: Set<number>; seen: Set<number> }) {
  const { camera, gl } = useThree(), pick = useEditor((s) => s.pick), top = useEditor((s) => s.top), [drag, setDrag] = useState(false), stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const hit = (x: number, y: number) => { const r = gl.domElement.getBoundingClientRect(), ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), camera); return ray.ray.intersectPlane(floor, new THREE.Vector3()); };
  const grab = (p: Pick) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation(); select(p); const from = hit(e.nativeEvent.clientX, e.nativeEvent.clientY), d = doorPoints(l), o = p?.type === 'door' ? d.inside : target(l, p); if (!from || !o) return;
    const dx = o.x - from.x, dz = o.z - from.z, sx = e.nativeEvent.clientX, sy = e.nativeEvent.clientY; let started = false; setDrag(true);
    const move = (m: PointerEvent) => { if (!started) { if (Math.hypot(m.clientX - sx, m.clientY - sy) < 5) return; started = true; checkpoint(); } const q = hit(m.clientX, m.clientY); if (q) change((n) => moveTo(n, p, q.x + dx, q.z + dz)); };
    const end = () => { setDrag(false); removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); stop.current = null; };
    stop.current = end; addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  };
  const on = (t: string, id?: number) => pick?.type === t && (id == null || ('id' in pick && pick.id === id)), d = doorPoints(l), a = rad(CAMERA_FOV.h / 2);
  return <><Room l={l} onFloor={() => select(null)} />
    {l.tables.map((t) => <Placed key={t.id} o={t} onPointerDown={grab({ type: 'table', id: t.id })}><TableModel t={t} /><Ring r={haloRadius(t)} color={on('table', t.id) ? '#ffe584' : bad.has(t.id) ? '#ff4f5a' : seen.has(t.id) ? '#7fd6ee' : '#5d7f86'} /><mesh geometry={G.disc} rotation={[-Math.PI / 2, 0, 0]} scale={haloRadius(t)} position={[0, 0.01, 0]}><meshBasicMaterial transparent opacity={on('table', t.id) ? 0.3 : 0.06} depthWrite={false} color="#ffe584" /></mesh></Placed>)}
    {l.items.map((o) => <Placed key={o.id} o={o} onPointerDown={grab({ type: 'item', id: o.id })}><ItemModel o={o} />{on('item', o.id) && <mesh position={[0, 0.02, 0]}><boxGeometry args={[(o.kind === 'plante' ? 0.6 : o.len) + 0.3, 0.02, o.kind === 'mur' ? 0.5 : 1.1]} /><meshBasicMaterial color="#ffe584" toneMapped={false} /></mesh>}</Placed>)}
    <group onPointerDown={grab({ type: 'camera' })}><CameraModel c={l.camera} big />{on('camera') && <group position={[l.camera.x, 0, l.camera.z]}><Ring r={0.5} color="#ffe584" /></group>}</group>
    <mesh position={[l.camera.x, 0.03, l.camera.z]} rotation={[-Math.PI / 2, 0, rad(l.camera.rot) - Math.PI / 2 - a]} raycast={() => null}><circleGeometry args={[Math.min(l.w, l.d) * 0.55, 32, 0, a * 2]} /><meshBasicMaterial color="#7fd6ee" transparent opacity={on('camera') ? 0.28 : 0.1} depthWrite={false} side={THREE.DoubleSide} /></mesh>
    <mesh position={[(d.inside.x + d.outside.x) / 2, 1.15, (d.inside.z + d.outside.z) / 2]} rotation={[0, rad(d.rot), 0]} onPointerDown={grab({ type: 'door' })}><boxGeometry args={[1.4, 2.2, 0.5]} /><meshBasicMaterial color="#ffe584" transparent opacity={on('door') ? 0.35 : 0.08} depthWrite={false} /></mesh>
    <Orbit l={l} enabled={!drag} top={top} /></>;
}
export default function EditorScene(p: { l: Layout; bad: Set<number>; seen: Set<number> }) { return <Canvas shadows="percentage" dpr={[1, 1.75]} frameloop="demand" camera={{ fov: 42, near: 0.1, far: 150 }} gl={{ toneMappingExposure: 1.15 }}><color attach="background" args={['#08242b']} /><Lights l={p.l} /><Plan {...p} /></Canvas>; }
