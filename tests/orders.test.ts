import { describe, expect, it } from 'vitest';
import { guestMay, guestView, parseAction } from '../src/domain/access';
import { Engine, newState, upgrade } from '../src/domain/engine';
import { tasks } from '../src/domain/estimate';
import { cleanMenu, parsePrice, visible } from '../src/domain/menu';
import { orderTotal, tableOrders } from '../src/domain/orders';
import { CALL_LABEL, type Action, type Notice } from '../src/domain/types';

const KEY = 'abcdefghijkm';
function open(table = 4) { const e = new Engine(newState(), () => 0.5), notes: Notice[] = []; e.state.auto = false; e.onNotice = (n) => notes.push(n); e.dispatch({ type: 'seat', table, guests: 2 }); return { e, notes, t: () => e.state.tables.find((t) => t.id === table)! }; }
const order = (more: Partial<Extract<Action, { type: 'order' }>> = {}): Action => ({ type: 'order', table: 4, key: KEY, lines: [{ dish: 4, qty: 2, price: 2400 }, { dish: 13, qty: 1, price: 600 }], ...more });

describe('commande par QR code', () => {
  it('va de la table à la cuisine, puis prévient le serveur', () => {
    const { e, notes, t } = open(); e.dispatch(order({ note: '  sans   sel ' }));
    expect(e.state.orders[0]).toMatchObject({ id: 1, table: 4, note: 'sans sel' }); expect(orderTotal(e.state.orders)).toBe(5400); expect(t().phase).toBe(1); expect(notes.at(-1)).toMatchObject({ to: 'kitchen' });
    e.dispatch({ type: 'orderStep', order: 1, lines: [0], step: 2 }); expect(notes.at(-1)).toEqual({ text: 'Table 4, à servir : 2 × Entrecôte frites', level: 'alert' });
    expect(tasks(e.state, CALL_LABEL)[0]).toMatchObject({ done: 'serve', text: 'À servir : 2 × Entrecôte frites' });
    e.dispatch({ type: 'serve', table: 4 }); expect(e.state.orders[0].lines.map((l) => l.step)).toEqual([3, 0]); expect(t()).toMatchObject({ phase: 2 }); expect(t().visitedAt).not.toBeNull();
  });
  it("signale l'alcool au serveur", () => { const { e, notes } = open(); e.dispatch(order()); e.dispatch({ type: 'orderStep', order: 1, lines: [1], step: 2 }); expect(notes.at(-1)!.text).toContain("vérifier l'âge"); });
  it('ne compte pas deux fois un envoi répété', () => { const { e } = open(); e.dispatch(order()); e.dispatch(order()); expect(e.state.orders).toHaveLength(1); });
  it('refuse en bloc une commande impossible', () => {
    const { e } = open(), no = (a: Action) => { e.dispatch(a); expect(e.state.orders).toHaveLength(0); };
    no(order({ table: 5 })); no(order({ key: 'x' })); no(order({ lines: [] })); no(order({ lines: [{ dish: 4, qty: 1, price: 1 }] })); no(order({ lines: [{ dish: 4, qty: 1.5, price: 2400 }] })); no(order({ lines: [{ dish: 4, qty: -1, price: 2400 }] })); no(order({ lines: null as never })); no(order({ lines: [null as never] }));
    e.dispatch({ type: 'dishSoldOut', dish: 13, value: true }); no(order()); e.dispatch({ type: 'dishSoldOut', dish: 13, value: false }); e.dispatch({ type: 'menuOpen', value: false }); no(order());
  });
  it('laisse le client annuler avant la préparation seulement', () => {
    const { e } = open(); e.dispatch(order()); e.dispatch({ type: 'orderStep', order: 1, lines: [0], step: 1 }); e.dispatch({ type: 'orderCancel', table: 4, key: KEY }); expect(e.state.orders).toHaveLength(1);
    e.dispatch({ type: 'orderStep', order: 1, lines: [0], step: 0 }); e.dispatch({ type: 'orderCancel', table: 4, key: KEY }); expect(e.state.orders).toHaveLength(0);
  });
  it("ne montre pas la commande d'un groupe au suivant, et l'efface ensuite", () => {
    const { e } = open(); e.dispatch(order()); e.dispatch({ type: 'orderStep', order: 1, lines: [0, 1], step: 2 }); e.dispatch({ type: 'serve', table: 4 }); e.tick(5); e.dispatch({ type: 'leave', table: 4 }); e.dispatch({ type: 'undo' }); expect(tableOrders(e.state, 4)).toHaveLength(1);
    e.dispatch({ type: 'leave', table: 4 }); e.tick(5); expect(e.state.orders).toHaveLength(1); e.dispatch({ type: 'clean', table: 4 }); e.dispatch({ type: 'seat', table: 4, guests: 2 }); expect(tableOrders(e.state, 4)).toHaveLength(0); e.tick(700); expect(e.state.orders).toHaveLength(0);
  });
  it('garde en cuisine un plat en cours si la table est libérée par erreur', () => { const { e } = open(); e.dispatch(order()); e.dispatch({ type: 'leave', table: 4 }); e.tick(1200); expect(e.state.orders).toHaveLength(1); });
  it("« Annuler » ne perd ni commande ni carte, mais reprend « Servi »", () => {
    const { e } = open(); e.dispatch({ type: 'visit', table: 4 }); e.dispatch(order()); e.dispatch({ type: 'dishRemove', dish: 1 }); e.dispatch({ type: 'undo' }); expect(e.state.orders).toHaveLength(1); expect(e.state.menu.dishes).toHaveLength(13); expect(tableOrders(e.state, 4)).toHaveLength(1);
    e.dispatch({ type: 'orderStep', order: 1, lines: [0], step: 2 }); e.dispatch({ type: 'serve', table: 4 }); e.dispatch(order({ key: KEY + 'z' })); e.dispatch({ type: 'undo' }); expect(e.state.orders.map((o) => o.lines[0].step)).toEqual([2, 0]);
  });
  it("garde l'appel en cours quand un plat est servi", () => { const { e, t } = open(); e.dispatch(order()); e.dispatch({ type: 'call', table: 4, kind: 'eau' }); e.dispatch({ type: 'orderStep', order: 1, lines: [0], step: 2 }); e.dispatch({ type: 'serve', table: 4 }); expect(t().call?.kind).toBe('eau'); });
  it('anime la cuisine en démonstration', () => { const e = new Engine(newState(), () => 0.5); let n = 0; e.onNotice = (x) => { if (x.text.includes('à servir')) n++; }; for (let i = 0; i < 700; i++) e.tick(10); expect(e.state.orderNo).toBeGreaterThan(2); expect(n).toBeGreaterThan(2); expect(e.state.orders.length).toBeLessThan(40); });
});
describe('carte', () => {
  it('cache un plat sans allergènes renseignés', () => {
    const { e } = open(), dish = { ...e.state.menu.dishes[0], id: 0, name: 'Nouveau', allergens: null }; e.dispatch({ type: 'dishSave', dish }); expect(e.state.menu.dishes).toHaveLength(15); expect(visible(e.state.menu)).toHaveLength(14); expect(guestView(e.state, 4).menu.dishes).toHaveLength(14);
    e.dispatch(order({ lines: [{ dish: 15, qty: 1, price: 850 }] })); expect(e.state.orders).toHaveLength(0);
  });
  it('déplace un plat dans sa rubrique', () => { const { e } = open(); e.dispatch({ type: 'dishMove', dish: 5, down: false }); expect(e.state.menu.dishes.slice(3, 5).map((d) => d.id)).toEqual([5, 4]); e.dispatch({ type: 'dishMove', dish: 5, down: false }); expect(e.state.menu.dishes[3].id).toBe(5); });
  it('est vide et fermée pour un vrai restaurant, même avec une ancienne sauvegarde', () => { const s = newState(undefined, { demo: false }) as Partial<ReturnType<typeof newState>>; delete s.menu; delete s.orders; delete s.orderNo; expect(upgrade(s as never)).toMatchObject({ menu: { open: false, dishes: [] }, orders: [], orderNo: 0 }); });
  it('nettoie ce qui vient du réseau', () => { expect(cleanMenu({ dishes: [{ name: ' A ', price: '12', allergens: ['lait', 'x'], id: 1 }, { name: 'B', price: 1, id: 1 }, { name: '', price: 1 }, null] })!.dishes).toMatchObject([{ id: 1, name: 'A', price: 12, allergens: ['lait'] }, { id: 2, allergens: null }]); });
  it('lit les prix à la française', () => { expect(['14,50', '14.5', '14', '1 200,00 €', 'x', '-3', '1,234'].map(parsePrice)).toEqual([1450, 1450, 1400, 120000, null, null, null]); });
  it("un client ne commande que pour sa table et ne touche ni à la carte ni à la cuisine", () => { expect(guestMay(order(), 4)).toBe(true); expect(guestMay(order(), 5)).toBe(false); for (const type of ['serve', 'orderStep', 'dishSave', 'menuOpen', 'dishRemove', 'dishSoldOut', 'dishMove']) expect(guestMay({ type, table: 4 } as never, 4)).toBe(false); expect(parseAction({ type: 'serve', table: 1 })).not.toBeNull(); });
});
