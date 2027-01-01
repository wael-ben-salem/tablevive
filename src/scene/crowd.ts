import * as THREE from 'three';
import { chairs, doorPoints, rad, toWorld, type Chair, type Layout, type P, type TableSpec } from '../domain/layout';
import { Walkway } from '../domain/paths';
import { SERVERS, type State, type Table } from '../domain/types';
import { Person } from './person';

interface Spot { spec: TableSpec; chairs: Chair[]; stand: P; people: Person[]; status: string; since: number; visit: number; by: string | null }
interface Waiter { body: Person; home: P; jobs: number[]; job: number | null; wait: number }

/** Traduit l'état du service en personnages qui marchent, s'assoient et servent. Ne modifie jamais l'état. */
export class Crowd {
  readonly root = new THREE.Group();
  readonly staff: Waiter[] = [];
  private way: Walkway; private door; private spots = new Map<number, Spot>(); private people = new Set<Person>(); private line: P[];
  private queue = new Map<number, { people: Person[]; table: number | null }>();
  constructor(layout: Layout, first: State) {
    this.way = new Walkway(layout); this.door = doorPoints(layout); this.line = this.way.queueSpots(24);
    for (const t of layout.tables) this.spots.set(t.id, { spec: t, chairs: chairs(t), stand: this.way.spot(t), people: [], status: 'free', since: 0, visit: -999, by: null });
    const bar = layout.items.find((i) => i.kind === 'bar'), far = { x: -this.door.inside.x * 0.8, z: -this.door.inside.z * 0.8 };
    SERVERS.forEach((_, i) => { const body = this.join(new Person(true)), home = this.way.spot(bar ? toWorld(bar, (i - 1) * Math.min(1.2, bar.len / 3.5), 0.95) : { x: far.x + (i - 1) * 0.8, z: far.z }); body.place(home, bar ? rad(bar.rot) : 0); this.staff.push({ body, home, jobs: [], job: null, wait: 0 }); });
    for (const t of first.tables) { const s = this.spots.get(t.id); if (!s) continue; if (t.status === 'busy') this.seat(t, s, first, true); this.remember(t, s); }
  }
  get counts() { return { people: this.people.size - this.staff.length, seated: [...this.people].filter((p) => p.seated).length }; }
  private join(p: Person) { this.people.add(p); this.root.add(p.root); return p; }
  private remember(t: Table, s: Spot) { s.status = t.status; s.since = t.since; s.visit = t.lastVisitAt; s.by = t.claimedBy; }
  private arrive(i: number) { const p = this.join(new Person()), o = this.door.outside; p.place({ x: o.x, z: o.z }, rad(this.door.rot)); p.delay = i * 0.5; return p; }
  private leave(p: Person, i = 0) { p.leaving = true; p.go([...this.way.path(p.at, this.door.inside), this.door.outside], () => { this.people.delete(p); this.root.remove(p.root); }, i * 0.4); }
  private seat(t: Table, s: Spot, state: State, now = false) {
    s.people.forEach((p) => this.leave(p)); s.people = [];
    /* Le groupe qui attendait à l'entrée garde les mêmes personnages. */
    let from: Person[] = []; for (const [id, q] of this.queue) if (q.table === t.id && !state.queue.some((x) => x.id === id)) { from = q.people; this.queue.delete(id); break; }
    for (let i = 0; i < t.guests; i++) {
      const c = s.chairs[i]; if (!c) break; const p = from.shift() ?? this.arrive(i), sit = () => { p.place(c, rad(c.rot)); p.seated = true; };
      if (now) { sit(); p.settle(); } else { const start = this.outside(p) ? this.door.inside : p.at; p.go([...(this.outside(p) ? [this.door.inside] : []), ...this.way.path(start, c), c], sit, i * 0.5); }
      s.people.push(p);
    }
    from.forEach((p) => this.leave(p));
  }
  private outside(p: Person) { return Math.hypot(p.at.x - this.door.outside.x, p.at.z - this.door.outside.z) < 0.3; }
  private send(id: number, who = -1) {
    if (this.staff.some((w) => w.job === id || w.jobs.includes(id))) return; const k = this.spots.get(id)!;
    const load = (w: Waiter) => (w.jobs.length + (w.job == null ? 0 : 1)) * 99 + Math.hypot(w.body.at.x - k.stand.x, w.body.at.z - k.stand.z), w = this.staff[who] ?? [...this.staff].sort((a, b) => load(a) - load(b))[0];
    if (w.jobs.length < 3) w.jobs.push(id);
  }
  private serve(w: Waiter, i: number, state: State, dt: number) {
    if (w.job == null && w.jobs.length) { w.job = w.jobs.shift()!; w.body.go(this.way.path(w.body.at, this.spots.get(w.job)!.stand)); w.wait = 2.6; w.body.carry(true); }
    else if (w.job != null && !w.body.path.length) {
      const s = this.spots.get(w.job)!; w.body.root.rotation.y = Math.atan2(s.spec.x - w.body.at.x, s.spec.z - w.body.at.z); w.wait -= dt;
      if (w.wait <= 0 && state.tables.find((t) => t.id === w.job)?.claimedBy !== SERVERS[i]) { w.job = null; if (!w.jobs.length) w.body.go(this.way.path(w.body.at, w.home), () => w.body.carry(false)); }
    }
  }
  update(state: State, dt: number, time: number, hideFaces: boolean) {
    const speed = state.speed === 0 ? 0 : state.speed > 20 ? 6 : state.speed > 1 ? 3.4 : 1;
    for (const t of state.tables) {
      const s = this.spots.get(t.id); if (!s) continue;
      if (t.status === 'busy' && (s.status !== 'busy' || s.since !== t.since || s.people.length !== Math.min(t.guests, s.chairs.length))) this.seat(t, s, state);
      else if (t.status !== 'busy' && s.people.length) { s.people.forEach((p, i) => this.leave(p, i)); s.people = []; }
      if (t.claimedBy && t.claimedBy !== s.by) this.send(t.id, SERVERS.indexOf(t.claimedBy)); else if ((t.status === 'busy' && t.lastVisitAt !== s.visit && t.lastVisitAt > 0) || (s.status === 'dirty' && t.status === 'free')) this.send(t.id);
      this.remember(t, s);
    }
    for (const [id, q] of this.queue) if (!state.queue.some((x) => x.id === id && x.status !== 'absent')) { q.people.forEach((p, i) => this.leave(p, i)); this.queue.delete(id); }
    let n = 0;
    for (const q of state.queue) {
      if (q.status === 'absent') continue; let k = this.queue.get(q.id);
      if (!k) { k = { people: Array.from({ length: Math.min(q.size, 8) }, (_, i) => this.arrive(i)), table: null }; this.queue.set(q.id, k); }
      k.table = q.table;
      for (const p of k.people) { const to = this.line[n++ % Math.max(1, this.line.length)], end = p.path.at(-1) ?? p.at; if (to && Math.hypot(end.x - to.x, end.z - to.z) > 0.05) p.go([...(this.outside(p) ? [this.door.inside] : []), ...this.way.path(this.outside(p) ? this.door.inside : p.at, to)], () => { p.root.rotation.y = rad(this.door.rot) + Math.random() - 0.5; }, p.delay); }
    }
    this.staff.forEach((w, i) => this.serve(w, i, state, dt * speed));
    for (const p of [...this.people]) { p.update(dt, speed, time); p.hideFace(hideFaces && !p.staff); }
  }
}
