import type { Party, State, Table } from './types';
import { Engine } from './engine';
import { linesText, readyLines } from './orders';
const MIN = 60;
export const band = (n: number) => (n < 3 ? 0 : n < 5 ? 1 : 2);
/** Part du repas restant à chaque étape. */
const LEFT = [1, 0.9, 0.6, 0.25, 0.08];
export const mealSeconds = (s: State, guests: number) => s.settings.mealMinutes[band(guests)] * MIN;
export const isLate = (s: State, t: Table) => t.status === 'busy' && t.visitedAt == null && s.now - t.since >= s.settings.delay * MIN;
/** Secondes avant libération : avancement du repas (60 %) et durée moyenne des groupes de même taille (40 %). */
export function secondsLeft(s: State, t: Table): number {
  const total = mealSeconds(s, t.guests), inPhase = s.now - t.phaseAt;
  if (t.phase > 3) return Math.max(8 * MIN - inPhase, MIN);
  const byPhase = Math.max(total * LEFT[t.phase] - inPhase, total * LEFT[t.phase + 1]);
  return 0.6 * byPhase + 0.4 * Math.max(total - (s.now - t.since), byPhase * 0.5);
}
export function firstToFree(s: State): Table | undefined { return s.tables.filter((t) => t.status === 'busy').sort((a, b) => secondsLeft(s, a) - secondsLeft(s, b))[0]; }
/** Attente estimée de chaque groupe, dans l'ordre d'arrivée. `null` si aucune table n'est assez grande. */
export function waits(s: State): Map<number, { seconds: number; table: number } | null> {
  const slots = s.tables.map((t) => ({ t, at: t.status === 'free' ? (t.heldFor ? mealSeconds(s, t.seats) : 0) : t.status === 'dirty' ? Math.max(MIN, 4 * MIN - (s.now - t.since)) : secondsLeft(s, t) + 4 * MIN })), out = new Map();
  for (const q of s.queue) {
    if (q.status !== 'waiting') continue;
    const c = slots.filter((a) => a.t.seats >= q.size).sort((a, b) => a.at - b.at || a.t.seats - b.t.seats)[0];
    out.set(q.id, c ? { seconds: c.at, table: c.t.id } : null);
    if (c) c.at += mealSeconds(s, q.size) + 4 * MIN;
  }
  return out;
}
/** Ce que voit un groupe sur son téléphone pendant l'attente. */
export interface LineView { restaurant: string; party: Party | null; ahead: number; seconds: number | null; now: number; until: number }
export function lineView(s: State, code: string): LineView {
  const i = s.queue.findIndex((q) => q.code === code), party = s.queue[i] ?? null;
  return { restaurant: s.layout.name, party, ahead: s.queue.slice(0, Math.max(0, i)).filter((q) => q.status === 'waiting').length, seconds: party ? waits(s).get(party.id)?.seconds ?? null : null, now: s.now, until: party ? Engine.until(party) : 0 };
}
/** Attente moyenne avant le premier passage, table par table, de la plus oubliée à la mieux suivie. */
export function forgotten(s: State) { return s.tables.flatMap((t) => { const b = s.stats.byTable[t.id]; return b?.n ? [{ id: t.id, n: b.n, late: b.late, wait: b.wait / b.n }] : []; }).sort((a, b) => b.wait - a.wait); }
/** Durée à table et passages, table par table, pour les clients déjà repartis. */
export function stays(s: State) { return s.tables.flatMap((t) => { const b = s.stats.byTable[t.id], n = b?.stays; return n ? [{ id: t.id, n, time: b.time / n, visits: b.visits / n, wait: b.n ? b.wait / b.n : null }] : []; }); }
export interface Task { table: Table; rank: number; tone: 'red' | 'orange' | 'plain'; text: string; done: 'visit' | 'clean' | 'checked' | 'found' | 'serve'; since: number; countdown: boolean }
export function tasks(s: State, label: Record<string, string>): Task[] {
  const out: Task[] = [];
  for (const t of s.tables) {
    const late = isLate(s, t), ready = readyLines(s, t.id);
    if (ready.length) out.push({ table: t, rank: 1, tone: 'red', text: `À servir : ${linesText(ready)}`, done: 'serve', since: Math.min(...ready.map((l) => l.at)), countdown: false });
    if (late) out.push({ table: t, rank: 0, tone: 'red', text: t.escalated ? 'Responsable prévenu' : "Personne n'est passé", done: 'visit', since: t.since, countdown: true });
    else if (t.unhappy) out.push({ table: t, rank: 1, tone: 'red', text: 'Client déçu : allez le voir', done: 'visit', since: t.phaseAt, countdown: false });
    else if (t.call) out.push({ table: t, rank: 1, tone: 'red', text: label[t.call.kind] + (t.call.pay ? `, ${t.call.pay === 'carte' ? 'par carte' : 'en espèces'}` : '') + ((t.call.split ?? 1) > 1 ? `, en ${t.call.split} parts` : ''), done: 'visit', since: t.call.at, countdown: false });
    else if (t.forgotten) out.push({ table: t, rank: 1, tone: 'red', text: `Objet oublié : ${t.forgotten}`, done: 'found', since: t.since, countdown: false });
    else if (t.check) out.push({ table: t, rank: 2, tone: 'orange', text: 'À vérifier : la caméra hésite', done: 'checked', since: t.since, countdown: false });
    else if (t.status === 'dirty') out.push({ table: t, rank: 3, tone: 'orange', text: 'À débarrasser', done: 'clean', since: t.since, countdown: false });
    else if (t.status === 'busy' && t.visitedAt == null) out.push({ table: t, rank: 4, tone: 'plain', text: 'Nouveaux clients', done: 'visit', since: t.since, countdown: true });
  }
  return out.sort((a, b) => a.rank - b.rank || a.since - b.since);
}
