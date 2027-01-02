import { cleanLayout, type Layout } from '../domain/layout';
import { cleanMenu, type Menu } from '../domain/menu';
import type { Settings, State } from '../domain/types';
const KEY = 'suivi-tables/restaurant';
export interface Saved { savedAt: number; layout: Layout; settings?: Settings; week?: State['week']; menu?: Menu }
export function parseSaved(raw: string | null | undefined): Saved | null {
  try { const r = JSON.parse(raw ?? 'null'), layout = cleanLayout(r?.layout); return layout ? { savedAt: Number(r.savedAt) || 0, layout, settings: r.settings, week: Array.isArray(r.week) && r.week.length === 7 ? r.week : undefined, menu: cleanMenu(r.menu) ?? undefined } : null; } catch { return null; }
}
export function loadLocal(): Saved | null { try { return parseSaved(localStorage.getItem(KEY)); } catch { return null; } }
export function saveLocal(s: Saved) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* stockage indisponible : le plan reste en mémoire */ } }
export const session = {
  get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* idem */ } },
};
