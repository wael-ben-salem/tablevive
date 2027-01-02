import { newDay, newSeen } from './journal';
import { visible } from './menu';
import { ORDER_ACTIONS, tableOrders } from './orders';
import type { Action, State } from './types';
/** Un client ne peut agir que sur sa table, et seulement pour demander ou annuler quelque chose. */
export function guestMay(a: Action, table: number): boolean { return (a.type === 'call' || a.type === 'uncall' || a.type === 'feedback' || a.type === 'order' || a.type === 'orderCancel') && a.table === table; }
/** Un groupe en attente ne peut agir que sur sa propre place. */
export function lineMay(a: Action, code: string): boolean { return (a.type === 'queueAdd' || a.type === 'queueLeave' || a.type === 'coming') && a.code === code; }
/** Ce que voit le téléphone d'un client : sa table, rien d'autre. */
export function guestView(s: State, table: number): State {
  return { ...s, menu: { ...s.menu, dishes: visible(s.menu) }, orders: tableOrders(s, table), tables: s.tables.filter((t) => t.id === table), queue: [], log: [], messages: [], bookings: [], history: [], week: [], days: [], today: newDay('', false), seen: newSeen(), stats: { revenue: 0, covers: 0, late: 0, turns: 0, waits: [], moods: { good: 0, ok: 0, bad: 0 }, byTable: {} }, layout: { ...s.layout, tables: s.layout.tables.filter((t) => t.id === table), items: [] } };
}
const TYPES = ['seat', 'visit', 'leave', 'clean', 'uncall', 'checked', 'found', 'claim', 'phase', 'call', 'feedback', 'queueAdd', 'queueLeave', 'coming', 'bookingAdd', 'bookingRemove', 'queueSeat', 'queueRemove', 'speed', 'auto', 'setting', 'week', 'day', 'layout', 'undo', 'reset', ...ORDER_ACTIONS];
/** Filtre ce qui vient du réseau. Le moteur borne ensuite chaque valeur. `detect` a sa propre entrée, avec son jeton. */
export function parseAction(raw: unknown): Action | null { const a = raw as Action | null; return a && typeof a === 'object' && TYPES.includes(a.type) ? a : null; }
