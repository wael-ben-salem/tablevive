import { useMemo, useRef, type ReactNode } from 'react';
import { useFrame, type ThreeElements } from '@react-three/fiber';
import * as THREE from 'three';
import { doorPoints, localChairs, rad, topSize, type CameraSpec, type Item, type Layout, type TableSpec, type Wall } from '../domain/layout';
import { chairLegs, chairWood, G, mat, wood } from './assets';

type V3 = [number, number, number];
export function Part({ g = 'box', c, p = [0, 0, 0], s = [1, 1, 1], r, flat }: { g?: keyof typeof G; c: string; p?: V3; s?: V3; r?: V3; flat?: boolean }) { return <mesh geometry={G[g]} material={mat(c)} position={p} scale={s} rotation={r} castShadow={!flat} receiveShadow />; }
export function Placed({ o, children, ...rest }: { o: { x: number; z: number; rot: number }; children: ReactNode } & ThreeElements['group']) { return <group position={[o.x, 0, o.z]} rotation={[0, rad(o.rot), 0]} {...rest}>{children}</group>; }

export function TableModel({ t }: { t: TableSpec }) {
  const { hw, hd } = topSize(t), seats = useMemo(() => localChairs(t), [t.shape, t.seats]);
  return <>
    <Part g="cyl" c="#2a3a3f" p={[0, 0.02, 0]} s={[0.34, 0.05, 0.34]} /><Part g="cyl" c="#2a3a3f" p={[0, 0.37, 0]} s={[0.05, 0.72, 0.05]} />
    {t.shape === 'ronde' ? <Part g="cyl" c="#d9ab78" p={[0, 0.76, 0]} s={[hw, 0.07, hw]} /> : <Part c="#d9ab78" p={[0, 0.76, 0]} s={[hw * 2, 0.07, hd * 2]} />}
    {seats.map((c, i) => <group key={i} position={[c.x, 0, c.z]} rotation={[0, rad(c.rot), 0]}><mesh geometry={chairWood} material={mat('#a9744a')} castShadow receiveShadow /><mesh geometry={chairLegs} material={mat('#2a3a3f')} castShadow /></group>)}
  </>;
}
const BOTTLES = ['#2f7f6f', '#c9783a', '#a9c6c9', '#8c3b42', '#d8b24c'];
export function ItemModel({ o }: { o: Item }) {
  if (o.kind === 'mur') return <><Part c="#1d5866" p={[0, 0.75, 0]} s={[o.len, 1.5, 0.14]} /><Part c="#b98a5c" p={[0, 1.53, 0]} s={[o.len + 0.04, 0.06, 0.2]} /></>;
  if (o.kind === 'plante') return <><Part g="cyl" c="#d8c7ae" p={[0, 0.3, 0]} s={[0.26, 0.6, 0.26]} />{Array.from({ length: 9 }, (_, i) => <Part key={i} g="ball" c={i % 2 ? '#3c8a57' : '#2f7449'} p={[Math.cos(i * 2.4) * 0.22, 0.95 + i * 0.07, Math.sin(i * 2.4) * 0.22]} s={[0.1, 0.38, 0.05]} r={[Math.sin(i) * 0.5, i * 2.4, Math.cos(i) * 0.5]} />)}</>;
  return <><Part c="#6b4527" p={[0, 0.55, 0]} s={[o.len, 1.1, 0.65]} /><Part c="#e8ddcb" p={[0, 1.13, 0]} s={[o.len + 0.15, 0.08, 0.85]} />{Array.from({ length: Math.max(1, Math.floor(o.len / 0.9)) }, (_, i, ) => <Part key={i} flat c="#7d5433" p={[(i - (Math.floor(o.len / 0.9) - 1) / 2) * 0.9, 0.55, 0.34]} s={[0.72, 0.8, 0.04]} />)}{Array.from({ length: Math.floor(o.len / 0.45) }, (_, i) => <Part key={'b' + i} g="cyl" flat c={BOTTLES[i % 5]} p={[-o.len / 2 + 0.3 + i * 0.45, 1.33, -0.2]} s={[0.05, 0.32 + (i % 3) * 0.05, 0.05]} />)}</>;
}
export function CameraModel({ c, big }: { c: CameraSpec; big?: boolean }) {
  return <group position={[c.x, 0, c.z]} rotation={[0, rad(c.rot), 0]}>{big && <Part g="cyl" c="#4a6b73" p={[0, c.h / 2, 0]} s={[0.025, c.h, 0.025]} />}<group position={[0, c.h, 0]} rotation={[rad(c.tilt), 0, 0]} scale={big ? 1.7 : 1}><Part c="#f2f4f2" s={[0.16, 0.16, 0.34]} /><Part g="cyl" c="#0b1c22" p={[0, 0, 0.2]} s={[0.065, 0.1, 0.065]} r={[Math.PI / 2, 0, 0]} /><Part g="ball" c="#ff4f5a" p={[0.05, 0.09, -0.1]} s={[0.022, 0.022, 0.022]} /></group></group>;
}
const HIGH = 2.9, GAP = 1.5;
/** Un côté de la salle. La partie haute disparaît quand la caméra est derrière, pour ne jamais cacher l'intérieur. */
function Side({ l, wall }: { l: Layout; wall: Wall }) {
  const tall = useRef<THREE.Group>(null), ns = wall === 'n' || wall === 's', len = ns ? l.w : l.d, rot = { n: 0, s: 180, o: 90, e: -90 }[wall], sign = wall === 'n' || wall === 'e' ? 1 : -1;
  const pos: V3 = wall === 'n' ? [0, 0, -l.d / 2] : wall === 's' ? [0, 0, l.d / 2] : wall === 'o' ? [-l.w / 2, 0, 0] : [l.w / 2, 0, 0], door = l.door.wall === wall ? l.door.at * sign : null;
  useFrame(({ camera: c }) => { if (tall.current) tall.current.visible = wall === 'n' ? c.position.z > pos[2] : wall === 's' ? c.position.z < pos[2] : wall === 'o' ? c.position.x > pos[0] : c.position.x < pos[0]; });
  const runs = door == null ? [[-len / 2 - 0.1, len / 2 + 0.1]] : [[-len / 2 - 0.1, door - GAP / 2], [door + GAP / 2, len / 2 + 0.1]];
  return <group position={pos} rotation={[0, rad(rot), 0]}>
    {runs.map(([a, b], i) => <group key={i} position={[(a + b) / 2, 0, -0.1]}><Part c="#1d5866" p={[0, 0.5, 0]} s={[b - a, 1, 0.2]} /><Part c="#b98a5c" p={[0, 1.03, 0]} s={[b - a, 0.06, 0.26]} /></group>)}
    {door != null && [-1, 1].map((k) => <Part key={k} c="#c99a68" p={[door + (k * GAP) / 2, 1.15, -0.1]} s={[0.1, 2.3, 0.28]} />)}{door != null && <Part c="#c99a68" p={[door, 2.3, -0.1]} s={[GAP + 0.1, 0.12, 0.28]} />}
    <group ref={tall}>{runs.map(([a, b], i) => <Part key={i} flat c="#e0d2b8" p={[(a + b) / 2, (HIGH + 1.06) / 2, -0.1]} s={[b - a, HIGH - 1.06, 0.18]} />)}{door != null && <Part flat c="#e0d2b8" p={[door, (HIGH + 2.36) / 2, -0.1]} s={[GAP, HIGH - 2.36, 0.18]} />}</group>
  </group>;
}
export function Room({ l, onFloor }: { l: Layout; onFloor?: () => void }) {
  const floor = useMemo(() => { const t = wood.clone(); t.repeat.set(l.w / 5.2, l.d / 5.2); t.needsUpdate = true; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.65 }); }, [l.w, l.d]), d = doorPoints(l);
  return <><mesh geometry={G.box} material={floor} position={[0, -0.1, 0]} scale={[l.w, 0.2, l.d]} receiveShadow onPointerDown={onFloor && ((e) => { e.stopPropagation(); onFloor(); })} />
    <group position={[(d.inside.x + d.outside.x) / 2, 0, (d.inside.z + d.outside.z) / 2]} rotation={[0, rad(d.rot), 0]}><Part flat c="#7d2f38" p={[0, 0.012, 0.15]} s={[1.2, 0.02, 1.5]} /></group>
    {(['n', 's', 'e', 'o'] as const).map((w) => <Side key={w} l={l} wall={w} />)}</>;
}
export function Lights({ l }: { l: Layout }) {
  const r = Math.hypot(l.w, l.d) / 2 + 1, sun = useRef<THREE.DirectionalLight>(null);
  return <><hemisphereLight args={['#fff1dc', '#38505a', 1.7]} /><directionalLight key={r} ref={sun} color="#ffe2b8" intensity={2.3} position={[-l.w * 0.45, 15, l.d * 0.6]} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0006} shadow-normalBias={0.03} shadow-camera-left={-r} shadow-camera-right={r} shadow-camera-top={r} shadow-camera-bottom={-r} shadow-camera-far={50} /></>;
}
