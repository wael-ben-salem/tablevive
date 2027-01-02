import * as THREE from 'three';
import type { P } from '../domain/layout';
import { blurMaterial, G, mat } from './assets';

const CLOTHES = ['#e9b83f', '#f4f1e6', '#6fb6cf', '#d9736a', '#8c77c9', '#6fb37a', '#d98b4a', '#3f6f9c'], SKIN = ['#e5b795', '#c98f68', '#8d5b3e', '#f0c8a8'], HAIR = ['#2c1c14', '#5a3a22', '#15110f', '#a9743c', '#7c7770'], LEGS = ['#2f4656', '#4b4038', '#56606b'];
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
function add(parent: THREE.Object3D, g: THREE.BufferGeometry, c: string, p: [number, number, number], s: [number, number, number], shadow = false) { const m = new THREE.Mesh(g, mat(c)); m.position.set(...p); m.scale.set(...s); m.castShadow = shadow; parent.add(m); return m; }

/** Personnage articulé, tourné vers +z. */
export class Person {
  readonly root = new THREE.Group();
  private body = new THREE.Group(); private head = new THREE.Group(); private blur = new THREE.Sprite(blurMaterial); private tray: THREE.Mesh | null = null;
  private legs: [THREE.Group, THREE.Group][] = []; private arms: [THREE.Group, THREE.Group][] = []; private step = Math.random() * 6;
  path: P[] = []; delay = 0; then: (() => void) | null = null; seated = false; leaving = false;
  constructor(readonly staff = false) {
    const shirt = staff ? '#f7f8f5' : pick(CLOTHES), skin = pick(SKIN), hair = pick(HAIR), pants = staff ? '#14242a' : pick(LEGS), b = this.body;
    this.root.add(b); b.position.y = 0.86; add(b, G.body, shirt, [0, 0.3, 0], [1, 1, 0.8], true); if (staff) add(b, G.box, '#14242a', [0, 0.12, 0.13], [0.34, 0.42, 0.08]);
    this.head.position.y = 0.8; b.add(this.head); add(this.head, G.ball, skin, [0, 0, 0], [0.15, 0.17, 0.15], true); add(this.head, G.hair, hair, [0, 0.02, -0.015], [0.165, 0.18, 0.165]).rotation.x = -0.35;
    if (!staff && Math.random() < 0.5) add(this.head, G.ball, hair, [0, -0.05, -0.1], [0.13, 0.19, 0.09]);
    this.blur.scale.set(0.46, 0.46, 1); this.blur.visible = false; this.head.add(this.blur);
    for (const s of [-1, 1]) {
      const t = new THREE.Group(), n = new THREE.Group(); t.position.x = s * 0.1; add(t, G.box, pants, [0, -0.21, 0], [0.14, 0.44, 0.16], true); n.position.y = -0.42; add(n, G.box, pants, [0, -0.2, 0], [0.12, 0.42, 0.13], true); add(n, G.box, '#1b1715', [0, -0.4, 0.05], [0.13, 0.07, 0.25]); t.add(n); b.add(t); this.legs.push([t, n]);
      const a = new THREE.Group(), f = new THREE.Group(); a.position.set(s * 0.24, 0.46, 0); add(a, G.box, shirt, [0, -0.15, 0], [0.1, 0.34, 0.11]); f.position.y = -0.3; add(f, G.box, skin, [0, -0.13, 0], [0.08, 0.27, 0.08]); a.add(f); b.add(a); this.arms.push([a, f]);
    }
    if (staff) { this.tray = add(b, G.cyl, '#c6d3d4', [0.3, 0.42, 0.42], [0.2, 0.02, 0.2]); this.tray.visible = false; }
  }
  get at(): P { return this.root.position; }
  place(p: P, rot?: number) { this.root.position.set(p.x, 0, p.z); if (rot != null) this.root.rotation.y = rot; }
  carry(v: boolean) { if (this.tray) this.tray.visible = v; }
  settle() { this.body.position.y = 0.48; }
  hideFace(v: boolean) { if (this.blur.visible !== v) for (const c of this.head.children) c.visible = (c === this.blur) === v; }
  go(path: P[], then: (() => void) | null = null, delay = 0) { this.path = path.slice(); this.then = then; this.delay = delay; this.seated = false; }
  /** Avance sur le chemin, puis anime le corps. `speed` : multiplicateur de la vitesse de marche. */
  update(dt: number, speed: number, time: number) {
    let walking = false;
    if (this.delay > 0) this.delay -= dt * speed;
    else if (this.path.length && speed > 0) {
      walking = true; let left = dt * 1.5 * speed; const p = this.root.position;
      while (left > 0 && this.path.length) {
        const q = this.path[0], d = Math.hypot(q.x - p.x, q.z - p.z);
        if (d <= left) { p.set(q.x, 0, q.z); left -= d; this.path.shift(); }
        else { let e = Math.atan2(q.x - p.x, q.z - p.z) - this.root.rotation.y; e = Math.atan2(Math.sin(e), Math.cos(e)); this.root.rotation.y += e * Math.min(1, dt * 10 * Math.max(1, speed)); p.x += ((q.x - p.x) / d) * left; p.z += ((q.z - p.z) / d) * left; left = 0; }
      }
      this.step += dt * 9 * Math.min(speed, 2.2);
      if (!this.path.length) { const f = this.then; this.then = null; f?.(); }
    }
    const s = this.seated, w = walking ? Math.sin(this.step) * 0.55 : 0, ease = Math.min(1, dt * 10), to = (o: THREE.Object3D, v: number) => { o.rotation.x += (v - o.rotation.x) * ease; };
    this.body.position.y += ((s ? 0.48 : 0.86) - this.body.position.y) * Math.min(1, dt * 7);
    this.legs.forEach(([t, n], i) => { const k = i ? -w : w; to(t, s ? -1.5 : k); to(n, s ? 1.5 : walking ? Math.max(0, -k) + 0.1 : 0); });
    this.arms.forEach(([a, f], i) => { const e = s ? Math.sin(time * 1.3 + this.step + i * 2) * 0.12 : 0; if (this.tray?.visible && i) { to(a, -0.5); to(f, -1.1); } else { to(a, s ? -0.75 + e : i ? w * 0.7 : -w * 0.7); to(f, s ? -0.75 - e : -0.15); } });
    this.head.rotation.y = s ? Math.sin(time * 0.5 + this.step) * 0.35 : 0;
  }
}
