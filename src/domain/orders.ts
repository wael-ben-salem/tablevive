/* Commandes passées depuis le QR code : de la table à la cuisine, puis de la cuisine à la table. */
import { cleanDish, MAX_DISHES, visible } from './menu';
import type { Action, Notice, Order, OrderLine, State, Table } from './types';

const MIN = 60;
type Notify = (text: string, level?: Notice['level'], to?: Notice['to']) => void;
export const ORDER_ACTIONS = ['order', 'orderCancel', 'orderStep', 'serve', 'dishSave', 'dishRemove', 'dishMove', 'dishSoldOut', 'menuOpen'] as const;
type OrderAction = Extract<Action, { type: (typeof ORDER_ACTIONS)[number] }>;
export const isOrderAction = (a: Action): a is OrderAction => (ORDER_ACTIONS as readonly string[]).includes(a.type);

/** Une commande appartient au groupe qui l'a passée : elle cesse d'être visible à table dès qu'il part. */
export const isLive = (s: State, o: Order) => s.tables.some((t) => t.id === o.table && t.status === 'busy' && t.since === o.since);
export const tableOrders = (s: State, table: number) => s.orders.filter((o) => o.table === table && isLive(s, o));
/** Ce qui attend d'être porté à une table. */
export const readyLines = (s: State, table: number) => tableOrders(s, table).flatMap((o) => o.lines.filter((l) => l.step === 2));
export const pending = (o: Order) => o.lines.some((l) => l.step >= 0 && l.step < 2);
export const orderTotal = (list: Order[]) => list.reduce((n, o) => n + o.lines.reduce((m, l) => m + (l.step < 0 ? 0 : l.qty * l.price), 0), 0);
export const lineText = (l: Pick<OrderLine, 'qty' | 'name'>) => `${l.qty} × ${l.name}`;
export const linesText = (list: OrderLine[]) => list.map(lineText).join(', ') + (list.some((l) => l.alcohol) ? " (alcool : vérifier l'âge)" : '');

export function applyOrder(s: State, a: OrderAction, notify: Notify) {
  const m = s.menu;
  switch (a.type) {
    case 'order': return place(s, a, notify);
    case 'orderCancel': {
      /* Le client ne peut plus annuler dès que la préparation a commencé. */
      const o = tableOrders(s, Number(a.table)).find((o) => o.key === a.key); if (!o || o.lines.some((l) => l.step !== 0)) return;
      s.orders = s.orders.filter((x) => x !== o); return notify(`Table ${o.table} : commande ${o.id} annulée par le client`, 'info', 'kitchen');
    }
    case 'orderStep': {
      const o = s.orders.find((o) => o.id === a.order); if (!o || !Array.isArray(a.lines) || ![-1, 0, 1, 2].includes(a.step)) return;
      const list = o.lines.filter((l, i) => a.lines.includes(i) && l.step >= 0 && l.step < 3 && l.step !== a.step), up = list.filter((l) => l.step < a.step);
      for (const l of list) { l.step = a.step; l.at = s.now; }
      if (!list.length || !isLive(s, o)) return;
      if (a.step === 2) notify(`Table ${o.table}, à servir : ${linesText(up)}`, 'alert');
      if (a.step === -1) notify(`Table ${o.table} : ${list.map(lineText).join(', ')} indisponible. Prévenez les clients.`, 'alert');
      return;
    }
    case 'serve': {
      const t = s.tables.find((t) => t.id === Number(a.table)), list = t ? readyLines(s, t.id) : []; if (!t || !list.length) return;
      for (const l of list) { l.step = 3; l.at = s.now; }
      t.lastVisitAt = s.now; if (!t.call && !t.unhappy) t.claimedBy = null;
      if (t.phase < 2 && list.some((l) => !l.bar)) { t.phase = 2; t.phaseAt = s.now; t.nextAt = null; }
      return;
    }
    case 'menuOpen': m.open = !!a.value; break;
    case 'dishSave': {
      const d = cleanDish(a.dish); if (!d) return; const i = m.dishes.findIndex((x) => x.id === d.id);
      if (i >= 0) m.dishes[i] = d; else { if (m.dishes.length >= MAX_DISHES) return; m.dishes.push({ ...d, id: Math.max(0, ...m.dishes.map((x) => x.id)) + 1 }); }
      break;
    }
    case 'dishRemove': m.dishes = m.dishes.filter((d) => d.id !== a.dish); break;
    case 'dishSoldOut': { const d = m.dishes.find((d) => d.id === a.dish); if (!d) return; d.soldOut = !!a.value; break; }
    case 'dishMove': {
      const i = m.dishes.findIndex((d) => d.id === a.dish), same = m.dishes.flatMap((d, k) => (d.cat === m.dishes[i]?.cat ? [k] : [])), j = same[same.indexOf(i) + (a.down ? 1 : -1)];
      if (i < 0 || j == null) return; [m.dishes[i], m.dishes[j]] = [m.dishes[j], m.dishes[i]]; break;
    }
  }
  m.rev++;
}

/** Tout ou rien : si un plat vient d'être épuisé ou de changer de prix, le client doit revoir sa commande. */
function place(s: State, a: Extract<Action, { type: 'order' }>, notify: Notify) {
  const t = s.tables.find((t) => t.id === Number(a.table));
  if (!s.menu.open || t?.status !== 'busy' || !/^[a-z0-9]{12,40}$/.test(String(a.key)) || s.orders.some((o) => o.key === a.key)) return;
  if (!Array.isArray(a.lines) || !a.lines.length || a.lines.length > 30 || tableOrders(s, t.id).filter(pending).length >= 10) return;
  const menu = visible(s.menu), lines: OrderLine[] = [];
  for (const l of a.lines) {
    const d = menu.find((d) => d.id === l?.dish), qty = Number(l?.qty); if (!d || d.soldOut || d.price !== l.price || !Number.isInteger(qty) || qty < 1 || qty > 20) return;
    lines.push({ dish: d.id, name: d.name, price: d.price, bar: d.bar, alcohol: d.alcohol, qty, step: 0, at: s.now });
  }
  s.orders.push({ id: ++s.orderNo, key: a.key, table: t.id, since: t.since, at: s.now, lines, note: String(a.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 140), auto: !!a.auto });
  if (t.phase === 0) { t.phase = 1; t.phaseAt = s.now; t.nextAt = null; }
  const n = lines.reduce((n, l) => n + l.qty, 0); notify(`Table ${t.id} : nouvelle commande, ${n} article${n > 1 ? 's' : ''}`, 'info', 'kitchen');
}

/** Les commandes terminées d'un groupe parti sont effacées après 10 minutes, avec leurs précisions. */
export function purgeOrders(s: State) {
  if (!s.orders.length) return;
  s.orders = s.orders.filter((o) => {
    if (isLive(s, o)) return true; if (s.now - o.at > 6 * 3600) return false;
    const t = s.tables.find((t) => t.id === o.table); return (pending(o) && !o.auto) || (!!t && s.now - t.since < 10 * MIN);
  });
}

/** Démonstration : des tables commandent et la cuisine avance, sans toucher aux commandes passées à la main. */
export function simulateOrders(s: State, notify: Notify) {
  const dishes = visible(s.menu).filter((d) => !d.soldOut);
  if (s.menu.open && dishes.length) for (const t of s.tables) {
    const h = t.id * 7 + Math.floor(t.since); if (t.status !== 'busy' || t.manual || t.phase !== 1 || t.visitedAt == null || h % 10 > 5 || tableOrders(s, t.id).length) continue;
    place(s, { type: 'order', table: t.id, key: `demo${t.id}x${h}`.padEnd(14, '0'), auto: true, lines: pick(dishes, t, h) }, notify);
  }
  for (const o of s.orders) {
    if (!o.auto || !isLive(s, o)) continue; const age = s.now - o.at;
    const due = (l: OrderLine, i: number) => { const ready = (l.bar ? 3 : 11 + i * 2) * MIN + (o.id * 37) % 90; return age > ready + 2 * MIN ? 3 : age > ready ? 2 : age > 50 + (o.id % 5) * 15 ? 1 : 0; };
    o.lines.forEach((l, i) => { const to = due(l, i); if (l.step < 0 || l.step >= to) return; if (to >= 2 && l.step < 2) notify(`Table ${o.table}, à servir : ${linesText([l])}`); l.step = to; l.at = s.now; });
  }
}
function pick(dishes: ReturnType<typeof visible>, t: Table, h: number) {
  const food = dishes.filter((d) => !d.bar && d.cat !== 'Desserts'), bar = dishes.filter((d) => d.bar), n = new Map<number, number>();
  for (let i = 0; i < t.guests; i++) for (const list of [food, i ? [] : bar]) if (list.length) { const d = list[(h + i * 3) % list.length]; n.set(d.id, (n.get(d.id) ?? 0) + 1); }
  return [...n].map(([dish, qty]) => ({ dish, qty, price: dishes.find((d) => d.id === dish)!.price }));
}
