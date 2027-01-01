import type { Action, State } from './types';
/** Un client ne peut agir que sur sa table, et seulement pour demander ou annuler quelque chose. */
export function guestMay(a: Action, table: number): boolean { return (a.type === 'call' || a.type === 'uncall') && a.table === table; }
/** Ce que voit le téléphone d'un client : sa table, rien d'autre. */
export function guestView(s: State, table: number): State {
  return { ...s, tables: s.tables.filter((t) => t.id === table), queue: [], log: [], messages: [], week: [], stats: { revenue: 0, covers: 0, late: 0, turns: 0, waits: [] }, layout: { ...s.layout, tables: s.layout.tables.filter((t) => t.id === table), items: [] } };
}
const TYPES = ['seat', 'visit', 'leave', 'clean', 'uncall', 'checked', 'claim', 'phase', 'call', 'queueAdd', 'queueSeat', 'queueRemove', 'speed', 'auto', 'setting', 'week', 'layout', 'undo', 'reset'];
/** Filtre ce qui vient du réseau. Le moteur borne ensuite chaque valeur. `detect` a sa propre entrée, avec son jeton. */
export function parseAction(raw: unknown): Action | null { const a = raw as Action | null; return a && typeof a === 'object' && TYPES.includes(a.type) ? a : null; }
