import { describe, expect, it } from 'vitest';
import { Finder, nearest, observe, things, type Claim } from '../src/camera/room';
import { measure, toCsv } from '../src/camera/report';
import { Studio, planFrom } from '../src/camera/studio';
import { topOf } from '../src/camera/top';
import { Roles, Tracker, alike, between, outfitOf, type Look, type Person } from '../src/camera/track';
import { CHAIR, PERSON, TABLE, type Det } from '../src/camera/vision';
import { cleanLayout } from '../src/domain/layout';
import { stays } from '../src/domain/estimate';
import { Engine, READS, newState, upgrade } from '../src/domain/engine';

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

describe('bilan de la vidéo', () => {
  const frames = (...parts: [number, Det[]][]) => track(parts.flatMap(([n, d]) => Array(n).fill(d)), (x) => (x.x1 === waiter.x1 ? red : grey)), zone = [{ ...table, key: 1, table: 7, byHand: false }], known = (f: Look[]) => { const r = new Roles(), p = f.flatMap((x) => x.people).find((x) => x.x1 === waiter.x1); if (p) r.tell(p, 'serveur'); return r; };
  it('mesure la durée à table, l\'attente et chaque passage', () => {
    const f = frames([4, []], [10, [left, right]], [3, [left, right, waiter]], [10, [left, right]], [4, [left, right, waiter]], [5, [left]], [12, []]), [t] = measure(f, zone, known(f), 1, 1);
    expect(t).toMatchObject({ id: 7, busy: 32, visits: 2, maybe: 0, wait: 10, stay: 32, open: false }); expect(t.stays).toEqual([{ from: 4, to: 36, guests: 2, first: 10, sure: 2, maybe: 0, early: false, late: false }]);
    expect(toCsv([t])).toContain('7;4,0;36,0;32,0;oui;2;10,0;2;0');
  });
  it('ignore un passant et une absence courte, signale une durée incomplète', () => {
    const [a] = measure(frames([5, []], [2, [left]], [10, []]), zone, new Roles(), 1, 1); expect(a.stays).toHaveLength(0);
    const [b] = measure(frames([10, [left]], [4, []], [10, [left]]), zone, new Roles(), 1, 1); expect(b.stays).toHaveLength(1); expect(b.stays[0]).toMatchObject({ early: true, late: true, first: null }); expect(b.wait).toBeNull();
    const [c] = measure(frames([2, []], [10, [left]], [10, []], [10, [right]], [10, []]), zone, new Roles(), 1, 0.5); expect(c.stays.map((s) => [s.from, s.to])).toEqual([[1, 6], [11, 16]]);
  });
  it('marque « estimé » un passage dont personne n\'a confirmé le serveur', () => { const f = frames([6, [left, right]], [8, [left, right, waiter]], [6, [left, right]]), [t] = measure(f, zone, new Roles(), 1, 1); expect(t).toMatchObject({ visits: 0, maybe: 1 }); });
});
describe('zones et personnes cachées', () => {
  it('suit une zone tracée à la main, et la retrouve après rechargement', () => {
    const s = studio(), far = box(PERSON, 100, 100, 80, 150), [l] = track([[left, far]]); s.fence(1, [{ x: 80, y: 80 }, { x: 220, y: 80 }, { x: 220, y: 300 }, { x: 80, y: 300 }]); s.show(l); expect([...s.at.values()]).toEqual([-1, 0]);
    const again = studio(); expect(again.restore(s.save())).toBe(true); expect(again.zones[0].poly![1].x).toBeCloseTo(220); expect(again.restore('[{"table":1}]')).toBe(false); expect(again.restore('x')).toBe(false);
    s.fence(1, null); s.show(l); expect([...s.at.values()]).toEqual([0, -1]);
  });
  it('retrouve une personne cachée 6 secondes, pas une autre habillée autrement', () => {
    const t = new Tracker(1), id = t.push([left], () => red).people[0].id; for (let i = 0; i < 6; i++) t.push([], () => red); expect(t.push([left], () => red).people[0].id).toBe(id);
    const u = new Tracker(1), a = u.push([left], () => red).people[0].id; for (let i = 0; i < 6; i++) u.push([], () => red); expect(u.push([left], () => grey).people[0].id).not.toBe(a);
  });
  it('une détection faible prolonge un suivi sans en créer un', () => { const t = new Tracker(1), weak = { ...left, s: 0.2 }; expect(t.push([], () => grey, [weak]).people).toHaveLength(0); const id = t.push([left], () => grey).people[0].id; expect(t.push([], () => grey, [weak]).people[0].id).toBe(id); });
});
it('compte les passages et la durée par table, même sur un service enregistré avant cette version', () => {
  const old = JSON.parse(JSON.stringify(newState(undefined, { demo: false }))); old.stats.byTable = { 2: { n: 1, wait: 60, late: 0 } }; for (const t of old.tables) delete t.visits;
  const e = new Engine(upgrade(old)); e.dispatch({ type: 'seat', table: 2, guests: 2 }); e.tick(120); e.dispatch({ type: 'visit', table: 2 }); e.tick(480); e.dispatch({ type: 'phase', table: 2, phase: 1 }); e.dispatch({ type: 'leave', table: 2 });
  expect(stays(e.state)).toEqual([{ id: 2, n: 1, time: 600, visits: 2, wait: 90 }]);
});
describe('plan dessiné à partir de la vidéo', () => {
  const b = { x1: 100, y1: 100, x2: 300, y2: 220 }, oval = (x: number, y: number) => ((x - 200) / 98) ** 2 + ((y - 130) / 30) ** 2 < 1;
  it('lit une table ronde et laisse son pied de côté', () => {
    const t = topOf((x, y) => oval(x, y) || (Math.abs(x - 200) < 15 && y > 130 && y < 218), b, 640, 360, 0.9)!; expect(t.round).toBe(true); expect(Math.max(...t.poly.map((p) => p.y))).toBeLessThan(170);
  });
  it('lit une table droite vue en biais, même avec un client devant un coin', () => {
    const on = (x: number, y: number) => y > 110 && y < 210 && x > 150 - (y - 110) * 0.4 && x < 250 + (y - 110) * 0.4, t = topOf((x, y) => on(x, y) && !(x > 250 && y > 170), b, 640, 360, 0.9)!;
    expect(t.round).toBe(false); expect(t.poly.length).toBeLessThanOrEqual(6); expect(topOf(() => false, b, 640, 360, 0.9)).toBeNull();
  });
  it('corrige la perspective : deux colonnes restent droites', () => {
    /* Même allée, tables de 100, 150 et 200 de large : les centres suivent la fuite vers le haut de l'image. */
    const zones = [[250, 150, 100], [250, 250, 150], [250, 350, 200]].flatMap(([, y, w], i) => [-1, 1].map((k) => ({ x1: 480 + k * w * 1.5 - w / 2, x2: 480 + k * w * 1.5 + w / 2, y1: y - 20, y2: y + 20, key: i * 2 + k, table: i * 2 + (k > 0 ? 2 : 1), byHand: false })));
    const l = planFrom(zones, () => 4, 960, 540), left = l.tables.filter((t) => t.id % 2), xs = left.map((t) => t.x); expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.3); expect(left[0].z).toBeLessThan(left[1].z); expect(left[1].z).toBeLessThan(left[2].z); expect(l.tables[0].z).toBeCloseTo(l.tables[1].z); expect(cleanLayout(l)).not.toBeNull();
  });
  it('garde le meilleur contour, et la forme choisie par un humain, sans toucher aux clients', () => {
    const s = studio(), l = track(Array(4).fill([table, left, right])), poly = [{ x: 400, y: 300 }, { x: 560, y: 300 }, { x: 480, y: 360 }]; play(s, l[3], 8); expect(s.state.tables[0].status).toBe('busy');
    s.outline([{ id: 1, top: { poly, round: true, score: 0.9 } }]); expect(s.state.layout.tables[0].shape).toBe('ronde'); expect(s.state.tables[0].guests).toBe(2); s.outline([{ id: 1, top: { poly, round: false, score: 0.6 } }]); expect(s.zones[0].top!.round).toBe(true);
    s.reshape(1, 'carree'); expect(s.state.layout.tables[0].shape).toBe('carree'); const again = studio(); again.restore(s.save()); again.outline([{ id: 1, top: { poly, round: true, score: 0.9 } }]); expect(again.state.layout.tables[0].shape).toBe('carree');
  });
});
describe('objet oublié', () => {
  const bag = { ...box(26, 340, 330, 40, 40), s: 0.6 }, none = (b: Det[]) => track([b])[0];
  const gone = () => { const s = studio(), told: string[] = []; s.engine.onNotice = (n) => { if (n.level === 'alert') told.push(n.text); }; play(s, none([table, left, right, bag]), 6); expect(s.state.tables[0].status).toBe('busy'); return { s, told, t: () => s.state.tables[0] }; };
  it("ne dit rien tant que les clients sont là, puis prévient après leur départ", () => {
    const { s, told, t } = gone(); s.dispatch({ type: 'visit', table: 1 }); expect(told).toEqual([]); play(s, none([table, bag]), 14); expect(t().status).toBe('dirty'); expect(t().forgotten).toBe('sac'); expect(told).toEqual(['Table 1 : objet oublié (sac). Les clients viennent de partir.']);
    play(s, none([table, bag]), 20); expect(t().status).toBe('dirty'); s.dispatch({ type: 'found', table: 1 }); play(s, none([table, bag]), 6); expect(t().forgotten).toBeNull(); expect(told.length).toBe(1); play(s, none([table]), 10); expect(t().status).toBe('free');
  });
  it("oublie l'alerte si l'objet est repris, et ne prend pas le sac d'un serveur ou d'un arrivant pour un oubli", () => {
    const { s, t, told } = gone(); play(s, none([table, bag]), 14); expect(t().forgotten).toBe('sac'); play(s, none([table]), 6); expect(t().forgotten).toBe('sac'); play(s, none([table]), 30); expect(t().forgotten).toBeNull(); expect(t().status).toBe('free');
    const before = told.length; play(s, none([table, bag]), 10); expect(t().forgotten).toBeNull(); expect(told.length).toBe(before); expect(observe([table], [box(PERSON, 330, 240, 80, 150), bag])[0].left).toEqual([]); expect(observe([table], [box(PERSON, 265, 300, 70, 120), bag])[0].left).toEqual([]); expect(observe([table], [{ ...bag, x1: 800, x2: 840 }])[0].left).toEqual([]);
  });
  it('ignore le décor et une table sombre prise pour un ordinateur', () => {
    const s = studio(); play(s, none([table, bag]), 30); play(s, none([table, left, right, bag]), 6); expect(s.state.tables[0].status).toBe('busy'); play(s, none([table, bag]), 16); expect(s.state.tables[0].forgotten).toBeNull(); expect(s.state.tables[0].status).toBe('free');
    expect(observe([table], [{ ...table, c: 63 }])[0].left).toEqual([]); expect(observe([table], [bag])[0].left).toEqual(['sac']);
  });
  it("laisse à un client voisin le manteau posé entre deux tables", () => {
    const next = box(TABLE, 400, 100, 160, 70), man = box(PERSON, 560, 60, 80, 150), coat = { ...bag, x1: 590, x2: 640, y1: 205, y2: 275 }, claims: Claim[] = [], zones = [next, { ...table, y1: 240, y2: 310 }];
    expect(things(zones, [man, coat])).toEqual([]); expect(things(zones, [coat])[0].zone).toBe(1); things(zones, [man, coat], claims); expect(things(zones, [coat], claims)).toEqual([]);
  });
  it('refuse un nom inventé venu du réseau', () => {
    const { s, t } = gone(); play(s, none([table]), 8); expect(t().status).toBe('dirty'); for (let i = 0; i < 4; i++) s.dispatch({ type: 'detect', tables: [{ id: 1, guests: 0, plates: 1, left: ['<b>x</b>'] }] }); expect(t().forgotten).toBeNull();
  });
});
