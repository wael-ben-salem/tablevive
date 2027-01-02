import { isLate } from '../domain/estimate';
import type { State, Table } from '../domain/types';
export const clock = (s: number) => { const m = Math.floor(s / 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export const mmss = (s: number) => { const n = Math.max(0, Math.floor(s)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
export const span = (s: number) => { const m = Math.max(0, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
export const euros = (cents: number, currency: string) => `${(cents / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\u00a0${currency}`;
export const people = (n: number) => `${n} personne${n > 1 ? 's' : ''}`;
/** Compte à rebours avant l'alerte, puis retard. */
export const countdown = (s: State, t: Table) => { const r = s.settings.delay * 60 - (s.now - t.since); return r > 0 ? mmss(Math.ceil(r)) : `Retard ${mmss(-r)}`; };
export const urgent = (s: State, t: Table) => (isLate(s, t) || !!t.call || !!t.forgotten) && !t.claimedBy;
const CALL = { serveur: 'appel', addition: 'addition', eau: 'eau', pain: 'pain' };
export function tableLabel(s: State, t: Table) { return `T${t.id} ` + (t.check ? 'à vérifier' : t.forgotten ? 'objet oublié' : t.status === 'free' ? (t.heldFor ? 'réservée' : 'libre') : t.status === 'dirty' ? 'débarrasser' : t.call ? CALL[t.call.kind] : t.visitedAt == null ? countdown(s, t) : span(s.now - t.since)); }
