import { describe, expect, it } from 'vitest';
import { Engine, newState, READS } from '../src/domain/engine';
import { cleanLayout, TEMPLATES, type Layout } from '../src/domain/layout';
import { Walkway } from '../src/domain/paths';
import { cameraSees, problems } from '../src/domain/checks';
import { secondsLeft, tasks, waits } from '../src/domain/estimate';
import { guestMay, guestView, parseAction } from '../src/domain/access';
import { CALL_LABEL, type Notice } from '../src/domain/types';

const seeded = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647;
function manual() { const e = new Engine(newState(), seeded()), notes: Notice[] = []; e.state.auto = false; e.onNotice = (n) => notes.push(n); return { e, notes, t: (id: number) => e.state.tables.find((t) => t.id === id)! }; }

describe('alertes', () => {
  it("prévient l'équipe à 5 minutes, puis le responsable 3 minutes après", () => {
    const { e, notes, t } = manual(); e.dispatch({ type: 'seat', table: 2, guests: 3 });
    e.tick(299); expect(notes).toHaveLength(0); e.tick(1); expect(notes.at(-1)).toMatchObject({ level: 'alert' }); expect(t(2).escalated).toBe(false);
    e.tick(180); expect(t(2).escalated).toBe(true); expect(notes).toHaveLength(2); expect(e.state.stats.late).toBe(1);
  });
  it('ne prévient pas si un serveur est passé, ni le responsable si un serveur s\'en occupe', () => {
    const { e, notes, t } = manual(); e.dispatch({ type: 'seat', table: 2, guests: 2 }); e.tick(120); e.dispatch({ type: 'visit', table: 2 }); e.tick(1200); expect(notes).toHaveLength(0);
    e.dispatch({ type: 'seat', table: 3, guests: 2 }); e.tick(310); e.dispatch({ type: 'claim', table: 3, by: 'Karim' }); e.tick(600); expect(t(3).escalated).toBe(false);
  });
  it("transmet le détail de l'addition au serveur", () => {
    const { e, t } = manual(); e.dispatch({ type: 'seat', table: 2, guests: 4 }); e.dispatch({ type: 'visit', table: 2 }); e.dispatch({ type: 'call', table: 2, kind: 'addition', pay: 'carte', split: 3 });
    expect(tasks(e.state, CALL_LABEL)[0].text).toBe("Demande l'addition, par carte, en 3 parts"); e.dispatch({ type: 'visit', table: 2 }); expect(t(2).phase).toBe(4); expect(t(2).call).toBeNull();
  });
});
describe('file et annulation', () => {
  it('garde la plus petite table adaptée, puis la rend après 10 minutes', () => {
    const { e, t } = manual(); e.dispatch({ type: 'queueAdd', name: 'Inès', size: 5 }); expect(e.state.queue[0]).toMatchObject({ status: 'notified', table: 6 }); e.tick(601); expect(t(6).heldFor).toBeNull(); expect(e.state.queue[0].status).toBe('absent');
  });
  it('signale un groupe trop grand', () => { const { e } = manual(); e.dispatch({ type: 'queueAdd', name: 'Club', size: 15 }); expect(waits(e.state).get(1)).toBeNull(); });
  it('annule le dernier geste sans reculer l\'horloge', () => { const { e, t } = manual(); e.dispatch({ type: 'seat', table: 1, guests: 2 }); e.tick(50); const n = e.state.now; e.dispatch({ type: 'undo' }); expect(t(1).status).toBe('free'); expect(e.state.now).toBe(n); });
});
describe('simulation', () => {
  it('tourne cinq heures sans état impossible', () => {
    const e = new Engine(newState(), seeded(3));
    for (let i = 0; i < 1800; i++) { e.tick(10); for (const t of e.state.tables) { expect(t.guests).toBeLessThanOrEqual(t.seats); if (t.status === 'busy') expect(secondsLeft(e.state, t)).toBeGreaterThan(0); if (t.heldFor) expect(e.state.queue.some((q) => q.id === t.heldFor)).toBe(true); } }
    expect(e.state.stats.turns).toBeGreaterThan(15);
  });
  it('remplit la salle à l\'ouverture en quelques minutes', () => { const e = new Engine(newState(), seeded(5)); e.tick(240); expect(e.state.tables.filter((t) => t.status === 'busy').length).toBeGreaterThan(5); });
  it('ne simule rien hors démonstration', () => { const e = new Engine(newState(TEMPLATES.bistrot, { demo: false }), seeded()); e.dispatch({ type: 'auto', value: true }); e.tick(7200); expect(e.state.tables.every((t) => t.status === 'free')).toBe(true); });
});
describe('caméra', () => {
  const see = (e: Engine, r: object, n: number) => { for (let i = 0; i < n; i++) e.dispatch({ type: 'detect', tables: [{ id: 2, guests: 0, ...r }] }); };
  it('attend plusieurs lectures et ne valide jamais un passage', () => {
    const { e, t } = manual(); see(e, { guests: 3 }, READS.seat - 1); expect(t(2).status).toBe('free'); see(e, { guests: 3 }, 1); expect(t(2)).toMatchObject({ status: 'busy', guests: 3 });
    see(e, { guests: 4 }, 20); expect(t(2).visitedAt).toBeNull(); see(e, { guests: 0, plates: 3 }, READS.leave); expect(t(2).status).toBe('dirty'); see(e, { plates: 0 }, READS.clean); expect(t(2).status).toBe('free');
  });
  it('demande une vérification quand elle hésite', () => { const { e, t } = manual(); see(e, { guests: 2, confidence: 0.4 }, 5); expect(t(2)).toMatchObject({ status: 'free', check: true }); e.dispatch({ type: 'checked', table: 2 }); expect(t(2).check).toBe(false); });
});
describe('plan', () => {
  it.each(Object.entries(TEMPLATES).filter(([k]) => k !== 'vide'))('le modèle %s est praticable', (_k, l) => { expect(problems(l)).toEqual([]); const w = new Walkway(l); for (const t of l.tables) expect(w.path(w.spot({ x: l.door.at, z: 0 }), t).length).toBeGreaterThan(1); expect(w.queueSpots(12)).toHaveLength(12); });
  const l: Layout = { ...TEMPLATES.vide, tables: [{ id: 1, x: 0, z: -3, rot: 0, shape: 'carree', seats: 4 }] };
  it('repère une table enfermée ou collée', () => {
    const shut = { ...l, items: [{ id: 1, kind: 'mur' as const, x: 0, z: 0, rot: 0, len: 12 }] }; expect(problems(shut).map((p) => p.text)).toContain("La table 1 est inaccessible depuis l'entrée.");
    expect(problems({ ...l, tables: [...l.tables, { ...l.tables[0], id: 2, x: 0.8 }] })[0].text).toContain('se touchent');
    expect(problems({ ...l, items: [{ id: 1, kind: 'bar', x: 0, z: -2.4, rot: 0, len: 4 }] })[0].text).toBe('La table 1 touche le bar.');
  });
  it('tient compte du champ et des murs pour la caméra', () => {
    const c = { ...l, camera: { x: 0, z: 4, h: 3, rot: 180, tilt: 20 } }; expect(cameraSees(c, l.tables[0])).toBe(true); expect(cameraSees({ ...c, camera: { ...c.camera, rot: 0 } }, l.tables[0])).toBe(false);
    expect(cameraSees({ ...c, items: [{ id: 1, kind: 'mur', x: 0, z: 0, rot: 0, len: 4 }] }, l.tables[0])).toBe(false);
  });
  it('nettoie un plan importé', () => { expect(cleanLayout({ a: 1 })).toBeNull(); const x = cleanLayout({ w: 999, tables: [{ id: 1, x: 'a', seats: 3 }, { id: 1 }], items: [{ kind: 'bombe' }] })!; expect(x.w).toBe(40); expect(x.tables.map((t) => t.id)).toEqual([1, 2]); expect(x.items).toEqual([]); });
  it('garde les clients quand le plan change pendant le service', () => { const { e, t } = manual(); e.dispatch({ type: 'seat', table: 2, guests: 4 }); e.dispatch({ type: 'layout', layout: { ...TEMPLATES.bistrot, tables: TEMPLATES.bistrot.tables.slice(0, 3) } }); expect(e.state.tables).toHaveLength(3); expect(t(2).guests).toBe(4); });
});
describe('droits du client', () => {
  it('limite le client à sa table', () => { expect(guestMay({ type: 'call', table: 4, kind: 'eau' }, 4)).toBe(true); expect(guestMay({ type: 'call', table: 5, kind: 'eau' }, 4)).toBe(false); expect(guestMay({ type: 'leave', table: 4 }, 4)).toBe(false); const v = guestView(newState(), 4); expect(v.tables.map((t) => t.id)).toEqual([4]); expect(v.week).toEqual([]); });
  it('refuse une action inconnue ou réservée à la caméra', () => { expect(parseAction({ type: 'detect' })).toBeNull(); expect(parseAction('x')).toBeNull(); });
});
