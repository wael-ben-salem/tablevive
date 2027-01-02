import { describe, expect, it } from 'vitest';
import { Counter, Finder, fromInstall, observe, parseInstall, toInstall } from '../src/camera/room';
import { CHAIR, PERSON, TABLE, type Det } from '../src/camera/vision';
import { Engine, READS, newState } from '../src/domain/engine';
import { TEMPLATES } from '../src/domain/layout';

const box = (c: number, x: number, y: number, w: number, h: number, s = 0.8): Det => ({ c, s, x1: x, y1: y, x2: x + w, y2: y + h });
const table = box(TABLE, 200, 200, 120, 60), other = box(TABLE, 600, 200, 120, 60), left = box(PERSON, 140, 150, 70, 120), right = box(PERSON, 310, 150, 70, 120), glass = box(41, 250, 205, 15, 25);
const zone = (d: Det, id: number) => ({ ...d, key: id, table: id, byHand: false });

const read = (...images: Det[][]) => { const c = new Counter([zone(table, 4)]); images.forEach((d) => c.push(d)); return c.read(); };

describe('ce que voit la caméra', () => {
  it('rattache chaque client à une seule table', () => { expect(observe([table, other], [left, right, glass]).map((o) => [o.guests, o.plates])).toEqual([[2, 1], [0, 0]]); });
  it('ignore une personne au loin', () => { expect(observe([{ ...table, x1: 0, x2: 900, y2: 400 }], [box(PERSON, 300, 170, 40, 60)])[0].guests).toBe(0); });
  it("ne dit rien d'une table cachée par quelqu'un qui passe", () => {
    const walker = box(PERSON, 100, 100, 400, 900), seen = observe([table], [walker])[0];
    expect(seen).toMatchObject({ guests: 0, hidden: true }); expect(read([walker])).toEqual([]);
  });
  it('ne retient pas un passage visible sur une seule image', () => { expect(read([], [left], [])[0].guests).toBe(0); expect(read([left, right], [left], [left, right])[0].guests).toBe(2); });
  it('signale une lecture incertaine', () => { expect(read([{ ...left, s: 0.38 }])[0].confidence).toBeLessThan(0.6); });
});
it("ne compte pas les clients d'une table voisine non suivie", () => {
  const near = box(TABLE, 200, 110, 120, 60), guest = box(PERSON, 150, 90, 70, 130), c = (zones: Parameters<typeof toInstall>[0]) => { const x = new Counter(zones); x.push([guest]); return x.read(); };
  expect(c([zone(table, 4)])[0].guests).toBe(1); // sans la voisine, l'erreur existe bien
  expect(c([zone(table, 4), { ...zone(near, 5), table: null }])).toMatchObject([{ id: 4, guests: 0 }]);
});
describe('installation', () => {
  it('trouve les tables, estime les places et ne reprend pas une table retirée', () => {
    const f = new Finder(); f.push([table, { ...other, s: 0.3 }, box(CHAIR, 150, 190, 50, 80), box(CHAIR, 320, 190, 50, 80), box(CHAIR, 235, 165, 50, 65)]); expect(f.zones).toHaveLength(1);
    f.push([table, { ...other, s: 0.3 }]); expect(f.zones).toHaveLength(2); expect(f.zones.every((z) => z.table === null)).toBe(true);
    const g = new Finder(); g.push([table, box(CHAIR, 150, 190, 50, 80), box(CHAIR, 320, 190, 50, 80), box(CHAIR, 235, 165, 50, 65)]); expect(g.estimate(g.zones[0].key)).toBe(4);
    g.remove(g.zones[0].key); g.push([table]); expect(g.zones).toHaveLength(0);
  });
  it('garde les zones en fractions et refuse un enregistrement abîmé', () => {
    const i = toInstall([zone(table, 3), { ...zone(other, 5), table: null }], 1000, 500); expect(i.zones.map((z) => z.table)).toEqual([3, null]); expect(fromInstall(parseInstall(JSON.stringify(i))!, 1000, 500)[0]).toMatchObject({ table: 3, x1: 200, y2: 260 });
    expect(parseInstall(JSON.stringify(toInstall([{ ...zone(other, 5), table: null }], 1000, 500)))).toBeNull(); expect(parseInstall('{"zones":[{"x1":"a"}]}')).toBeNull(); expect(parseInstall('???')).toBeNull();
  });
});
it("de la caméra à la file d'attente : la table libérée va au premier groupe", () => {
  const e = new Engine(newState({ ...TEMPLATES.vide, tables: [{ id: 4, x: 0, z: 0, rot: 0, shape: 'carree', seats: 4 }] }, { demo: false, now: 72000 })), c = new Counter([zone(table, 4)]), t = () => e.state.tables[0];
  const see = (dets: Det[], n: number) => { for (let i = 0; i < n; i++) { e.dispatch({ type: 'detect', tables: (c.push(dets), c.read()) }); e.tick(5); } };
  see([left, right], READS.seat); expect(t()).toMatchObject({ status: 'busy', guests: 2 });
  e.dispatch({ type: 'queueAdd', name: 'Nora', size: 4 }); expect(e.state.queue[0].status).toBe('waiting');
  see([glass], READS.leave); expect(t().status).toBe('dirty'); expect(e.state.queue[0].status).toBe('waiting');
  see([], READS.clean); expect(t().status).toBe('free'); expect(e.state.queue[0]).toMatchObject({ status: 'notified', table: 4 });
});
it('constate un départ même si la vaisselle est vue une fois sur deux', () => {
  const e = new Engine(newState(undefined, { demo: false })), see = (guests: number, plates: number) => e.dispatch({ type: 'detect', tables: [{ id: 2, guests, plates }] });
  for (let i = 0; i < READS.seat; i++) see(2, 0); for (let i = 0; i < READS.leave; i++) see(0, i % 2); expect(e.state.tables.find((t) => t.id === 2)!.status).toBe('dirty');
});
