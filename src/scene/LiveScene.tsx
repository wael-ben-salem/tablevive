import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { doorPoints, haloRadius, localChairs, rad, topSize, type Layout, type TableSpec } from '../domain/layout';
import { CAMERA_FOV } from '../domain/checks';
import { firstToFree, isLate } from '../domain/estimate';
import type { State } from '../domain/types';
import { live } from '../store/restaurant';
import { tableLabel, urgent } from '../ui/format';
import { COLORS, G } from './assets';
import { Crowd } from './crowd';
import { ItemModel, Lights, Part, Placed, Room, TableModel } from './Furniture';
import { Orbit } from './Orbit';

export type View = 'libre' | 'camera' | 'entree' | 'serveur';
/** D'où vient l'état affiché : le service en cours, sauf pour un essai. */
type Source = () => State;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Halo de couleur, assiettes et verres : ce qui change pendant le service. */
function TableStatus({ t, live }: { t: TableSpec; live: Source }) {
  const r = haloRadius(t), ring = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []), disc = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }), []), first = useRef<THREE.Mesh>(null), plates = useRef<THREE.Group>(null), { hw, hd } = topSize(t);
  const spots = useMemo(() => localChairs(t).map((c) => (t.shape === 'ronde' ? [c.x * ((hw - 0.2) / (hw + 0.36)), c.z * ((hw - 0.2) / (hw + 0.36))] : [c.x, Math.sign(c.z) * (hd - 0.2)])), [t, hw, hd]);
  useFrame(({ clock }) => {
    const s = live(), x = s.tables.find((u) => u.id === t.id); if (!x) return; const c = COLORS[x.status], alert = (isLate(s, x) || x.call) && !x.claimedBy;
    ring.color.set(c); disc.color.set(c); disc.opacity = alert ? (calm ? 0.5 : 0.3 + 0.22 * Math.sin(clock.elapsedTime * 5)) : 0.2; if (first.current) first.current.visible = firstToFree(s)?.id === t.id;
    const eating = x.status === 'busy' && (x.phase === 2 || x.phase === 3);
    plates.current?.children.forEach((p, i) => { p.visible = (eating || x.status === 'dirty') && i < Math.max(1, x.guests); p.children[1].visible = eating; p.children[2].visible = x.status === 'dirty'; });
  });
  return <><group rotation={[-Math.PI / 2, 0, 0]} scale={[r, r, 1]}><mesh geometry={G.disc} material={disc} position={[0, 0, 0.012]} /><mesh geometry={G.ring} material={ring} position={[0, 0, 0.016]} /><mesh ref={first} geometry={G.thin} position={[0, 0, 0.018]}><meshBasicMaterial color={COLORS.first} toneMapped={false} /></mesh></group>
    <group ref={plates}>{spots.map(([x, z], i) => <group key={i} position={[x, 0.8, z]}><Part flat g="cyl" c="#fffdf7" p={[0, 0.01, 0]} s={[0.14, 0.02, 0.14]} /><Part flat g="ball" c={i % 2 ? '#6aa84f' : '#d9793f'} p={[0, 0.03, 0]} s={[0.09, 0.05, 0.09]} /><Part flat c="#7c3d22" p={[0.03, 0.025, 0.02]} s={[0.1, 0.012, 0.04]} /></group>)}</group></>;
}

function Life({ l, live, view, blur, onCrowd }: { l: Layout; live: Source; view: View; blur: boolean; onCrowd: (c: Crowd) => void }) {
  const crowd = useMemo(() => new Crowd(l, live()), [l, live]), cut = useRef(true), at = useMemo(() => new THREE.Vector3(), []), look = useMemo(() => new THREE.Vector3(), []), wp = useMemo(() => new THREE.Vector3(), []), wl = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => onCrowd(crowd), [crowd, onCrowd]); useEffect(() => { cut.current = true; }, [view, l]);
  useFrame(({ camera, clock, size }, raw) => {
    const dt = Math.min(0.08, raw); crowd.update(live(), dt, clock.elapsedTime, blur && view === 'camera'); if (view === 'libre') return;
    const cam = camera as THREE.PerspectiveCamera, a = size.width / size.height; let fov = 58;
    if (view === 'camera') { const c = l.camera, y = rad(c.rot), t = rad(c.tilt); wp.set(c.x, c.h, c.z); wl.set(c.x + Math.sin(y) * Math.cos(t), c.h - Math.sin(t), c.z + Math.cos(y) * Math.cos(t)); fov = a > 1 ? (Math.atan(Math.tan(rad(CAMERA_FOV.h / 2)) / a) * 360) / Math.PI : 80; }
    else if (view === 'entree') { const d = doorPoints(l); wp.set(d.outside.x, 3.1, d.outside.z); wl.set(-d.inside.x * 0.3, 0, -d.inside.z * 0.3); }
    else { const w = crowd.staff.find((s) => s.job != null) ?? crowd.staff[1], r = w.body.root.rotation.y, p = w.body.at; wp.set(p.x - Math.sin(r) * 2.8, 2.6, p.z - Math.cos(r) * 2.8); wl.set(p.x + Math.sin(r) * 2.2, 0.8, p.z + Math.cos(r) * 2.2); }
    const k = cut.current || calm || view !== 'serveur' ? 1 : 1 - Math.pow(0.02, dt); cut.current = false; at.lerp(wp, k); look.lerp(wl, k); cam.position.copy(at); cam.lookAt(look); if (Math.abs(cam.fov - fov) > 0.1) { cam.fov = fov; cam.updateProjectionMatrix(); }
  });
  return <primitive object={crowd.root} />;
}

/** Place les étiquettes HTML au-dessus des tables, sans qu'elles se chevauchent : alertes d'abord, puis les plus proches. */
function Labels({ l, live, box }: { l: Layout; live: Source; box: React.RefObject<HTMLDivElement | null> }) {
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    const s = live(), put: [number, number][] = [], gap = size.width < 520 ? 74 : 104;
    const list = [...(box.current?.children ?? [])].map((e) => { const el = e as HTMLElement, id = Number(el.dataset.id), t = s.tables.find((x) => x.id === id), p = l.tables.find((x) => x.id === id); return { el, t, p, d: p && t ? camera.position.distanceTo(v.set(p.x, 1.7, p.z)) - (urgent(s, t) ? 99 : 0) : 0 }; }).sort((a, b) => a.d - b.d);
    for (const { el, t, p } of list) {
      if (!t || !p) { el.style.display = 'none'; continue; } v.set(p.x, 1.75, p.z).project(camera); const x = ((v.x + 1) / 2) * size.width, y = ((1 - v.y) / 2) * size.height;
      const ok = v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && !put.some((q) => Math.abs(q[0] - x) < gap && Math.abs(q[1] - y) < 30); el.style.display = ok ? '' : 'none'; if (!ok) continue; put.push([x, y]); el.style.transform = `translate(-50%,-50%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      const text = tableLabel(s, t), c = 'lb ' + (urgent(s, t) ? 'al' : t.status); if (el.textContent !== text) el.textContent = text; if (el.className !== c) el.className = c;
    }
  }, 1);
  useFrame(({ gl, scene, camera }) => gl.render(scene, camera), 2);
  return null;
}

export default function LiveScene({ layout: l, source = live, view, blur, onPick, onCrowd }: { layout: Layout; source?: Source; view: View; blur: boolean; onPick: (id: number) => void; onCrowd: (c: Crowd) => void }) {
  const box = useRef<HTMLDivElement>(null);
  return <><Canvas shadows="percentage" dpr={[1, 1.75]} camera={{ fov: 42, near: 0.1, far: 150 }} gl={{ toneMappingExposure: 1.15 }}>
    <color attach="background" args={['#08242b']} /><Lights l={l} /><Room l={l} />
    {l.tables.map((t) => <Placed key={t.id} o={t} onClick={(e) => { e.stopPropagation(); if (e.delta < 6) onPick(t.id); }}><TableModel t={t} /><TableStatus t={t} live={source} /></Placed>)}
    {l.items.map((o) => <Placed key={o.id} o={o}><ItemModel o={o} /></Placed>)}
    <Life l={l} live={source} view={view} blur={blur} onCrowd={onCrowd} />{view === 'libre' && <Orbit l={l} />}<Labels l={l} live={source} box={box} />
  </Canvas><div className="labs" ref={box}>{l.tables.map((t) => <button key={t.id} data-id={t.id} className="lb" onClick={() => onPick(t.id)} />)}</div></>;
}
