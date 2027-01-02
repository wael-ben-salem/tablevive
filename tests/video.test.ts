import { describe, expect, it } from 'vitest';
import { Finder, nearest } from '../src/camera/room';
import { Studio, planFrom } from '../src/camera/studio';
import { Roles, Tracker, alike, between, outfitOf, type Look, type Person } from '../src/camera/track';
import { CHAIR, PERSON, TABLE, type Det } from '../src/camera/vision';
import { cleanLayout } from '../src/domain/layout';
import { Engine, READS, newState } from '../src/domain/engine';

const box = (c: number, x: number, y: number, w: number, h: number): Det => ({ c, s: 0.9, x1: x, y1: y, x2: x + w, y2: y + h });
const table = box(TABLE, 400, 300, 160, 70), left = box(PERSON, 320, 240, 80, 150), right = box(PERSON, 560, 240, 80, 150), waiter = box(PERSON, 440, 130, 80, 250);
const red = [0.5, 0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], grey = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.5, 0];
const track = (list: Det[][], wear: (b: { x1: number }) => number[] = () => grey) => { const t = new Tracker(); return list.map((d) => t.push(d, wear)); };
const studio = () => { const f = new Finder(), s = new Studio(960, 540, 72000); f.push([table, box(CHAIR, 330, 300, 60, 90), box(CHAIR, 570, 300, 60, 90)]); s.adopt(f); return s; };
const play = (s: Studio, l: Look, seconds: number) => { for (let t = 0; t < seconds; t += s.step) s.show(l); };

describe('suivi des personnes', () => {
  it('garde le même numéro quand quelqu\'un se déplace ou disparaît un instant', () => {
    const at = (x: number) => box(PERSON, x, 200, 60, 160), l = track([[at(100), left], [at(125), left], [left], [at(170), left]]), id = l[0].people[0].id;
    expect(l[1].people[0].id).toBe(id); expect(l[3].people[0].id).toBe(id); expect(new Set(l.flatMap((x) => x.people.map((p) => p.id))).size).toBe(2);
    expect(between(l[0], l[1], 0.5)[0].x1).toBeCloseTo(112.5);
  });
  it('lit la couleur des vêtements', () => {
    const paint = (r: number, g: number, b: number) => { const px = new Uint8ClampedArray(100 * 100 * 4); for (let i = 0; i < px.length; i += 4) px.set([r, g, b, 255], i); return outfitOf(px, 100, 100, { x1: 10, y1: 0, x2: 90, y2: 100 })!; };
    expect(alike(paint(200, 20, 20), paint(150, 15, 15))).toBeGreaterThan(0.95); expect(alike(paint(200, 20, 20), paint(20, 20, 200))).toBeLessThan(0.1); expect(alike(paint(20, 20, 20), paint(240, 240, 240))).toBe(0);
  });
});
describe('rôles', () => {
  it("rattache un serveur à la table devant lui, pas à la petite table du fond", () => {
    const back = box(TABLE, 287, 441, 230, 146), front = box(TABLE, 5, 587, 1242, 135); expect(nearest(box(PERSON, 420, 76, 327, 513), [back, front], true)).toBe(1); expect(nearest(box(PERSON, 186, 318, 141, 214), [back, front], true)).toBe(0);
  });
  it('estime un serveur debout près de clients assis, sans en être sûr', () => {
    const far = new Roles(), deep = track(Array(3).fill([left, right, box(PERSON, 440, 190, 70, 130)])); deep.forEach((x) => far.watch(x.people, [table])); expect(deep[2].people.every((p) => far.of(p).kind === 'client')).toBe(true); // assis au fond
    const r = new Roles(), l = track([[left, right, waiter], [left, right, waiter], [left, right, waiter]]); l.forEach((x) => r.watch(x.people, [table]));
    expect(l[1].people.map((p) => r.of(p))).toEqual([{ kind: 'client', sure: false }, { kind: 'client', sure: false }, { kind: 'serveur', sure: false }]);
  });
  it("reconnaît la tenue d'un serveur montré une fois, et l'oublie sur demande", () => {
    const r = new Roles(), p = (id: number, outfit: number[]): Person => ({ ...left, id, outfit }); r.tell(p(1, red), 'serveur');
    expect(r.of(p(2, red))).toEqual({ kind: 'serveur', sure: true }); expect(r.of(p(3, grey)).kind).not.toBe('serveur');
    r.tell(p(2, red), 'client'); expect(r.of(p(2, red)).kind).toBe('client'); r.tell(p(1, red), null); expect(r.of(p(4, red)).kind).not.toBe('serveur');
  });
});
describe("service d'essai", () => {
  it('construit un plan valide dont les tables ne se recouvrent pas', () => {
    const zones = Array.from({ length: 6 }, (_, i) => ({ ...box(TABLE, 400 + i * 5, 200 + i * 20, 80, 40), key: i, table: i + 1, byHand: false })), l = planFrom(zones, () => 3, 960, 540);
    expect(cleanLayout(l)!.tables).toHaveLength(6); expect(l.tables[0].seats).toBe(4); for (const a of l.tables) for (const b of l.tables) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1.5);
  });
  it("va de l'arrivée au SMS : chrono, alerte, départ, table propre, groupe prévenu", () => {
    const s = studio(), notes: string[] = [], ready: string[] = [], t = () => s.state.tables[0], [full, empty] = track([[left, right], []]); s.engine.onNotice = (n) => notes.push(n.text); s.engine.onReady = (q) => ready.push(q.name);
    play(s, full, 4); expect(t()).toMatchObject({ status: 'busy', guests: 2 }); s.dispatch({ type: 'queueAdd', name: 'Nora', size: 2 });
    play(s, full, 16); expect(notes.some((x) => x.startsWith('Table 1 attend'))).toBe(true);
    play(s, empty, 7); expect(t().status).toBe('dirty'); play(s, empty, 7); expect(t().status).toBe('free'); expect(ready).toEqual(['Nora']); expect(s.state.messages[0].to).toBe('Nora');
    play(s, full, 4); expect(t().status).toBe('busy'); expect(s.state.queue).toHaveLength(0);
  });
  it('ne compte pas le serveur comme client, et seul un serveur sûr arrête le chrono', () => {
    const s = studio(), [a, b] = track([[left, right], [left, right, waiter]], (x) => (x.x1 === waiter.x1 ? red : grey)), t = () => s.state.tables[0]; play(s, a, 4); play(s, b, 6);
    expect(t()).toMatchObject({ guests: 2, visitedAt: null }); s.roles.tell(b.people[2], 'serveur'); play(s, b, 2); expect(t().visitedAt).not.toBeNull();
  });
  it('agrandit une table quand plus de clients que prévu y sont assis', () => {
    const s = studio(), four = track([[left, right, box(PERSON, 410, 210, 60, 120), box(PERSON, 490, 210, 60, 120)]])[0]; expect(s.state.tables[0].seats).toBe(2); play(s, four, 5); expect(s.state.tables[0]).toMatchObject({ seats: 4, guests: 4 });
  });
});
it('sort de la file le groupe qui s\'assoit à la table gardée', () => {
  const e = new Engine(newState(undefined, { demo: false })); e.dispatch({ type: 'queueAdd', name: 'Nora', size: 2 }); const id = e.state.queue[0].table!;
  for (let i = 0; i < READS.seat; i++) e.dispatch({ type: 'detect', tables: [{ id, guests: 2 }] }); expect(e.state.queue).toHaveLength(0); expect(e.state.tables.find((t) => t.id === id)).toMatchObject({ status: 'busy', heldFor: null });
});
it('ne propose pas une table où la caméra voit quelqu\'un s\'asseoir', () => {
  const e = new Engine(newState({ name: 'x', w: 8, d: 7, door: { wall: 's', at: 0 }, tables: [{ id: 1, x: 0, z: 0, rot: 0, shape: 'carree', seats: 4 }], items: [], camera: { x: 0, z: 3, h: 3, rot: 180, tilt: 26 } }, { demo: false })); const see = (guests: number) => e.dispatch({ type: 'detect', tables: [{ id: 1, guests, plates: 0 }] });
  see(1); e.dispatch({ type: 'queueAdd', name: 'Nora', size: 4 }); expect(e.state.queue[0].status).toBe('waiting'); see(0); expect(e.state.queue[0]).toMatchObject({ status: 'notified', table: 1 });
});
