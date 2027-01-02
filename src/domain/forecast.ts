/* Prévision d'affluence : moyenne des mêmes jours de la semaine, les plus récents comptant davantage. Rien n'est envoyé ni acheté. */
import { addDays, daysBetween, serviceDate, utc, weekday, type DayLog } from './journal';
import type { State } from './types';

export interface Shift { present: number; servers: number }
export interface Forecast {
  date: string;
  /** `same` : mêmes jours de la semaine. `all` : faute de mieux, tous les jours. `closed` : d'habitude fermé. */
  from: 'same' | 'all' | 'closed'; samples: number;
  covers: number; low: number; high: number;
  /** Heure la plus chargée, clients présents et serveurs conseillés, midi (avant 16 h) et soir. */
  peak: number; noon: Shift | null; evening: Shift | null;
  booked: number; holiday: string | null;
}
/** Il faut au moins trois journées mesurées avant d'annoncer un chiffre. */
export const ENOUGH = 3;
const FADE = 0.8, WEEKS = 8;
export const usable = (s: Pick<State, 'days'>) => s.days.filter((d) => !d.skip && d.groups > 0);
export const isNoon = (h: number) => h >= 5 && h < 16;
/** Heures dans l'ordre du service : 23 h, puis minuit. */
export const hoursOf = (d: DayLog) => Object.entries(d.hours).map(([h, x]) => [Number(h), x] as const).sort(([a], [b]) => ((a + 19) % 24) - ((b + 19) % 24));
export const presentAt = (d: DayLog, noon?: boolean) => Math.max(0, ...hoursOf(d).filter(([h]) => noon == null || isNoon(h) === noon).map(([, x]) => x[1]));

/** Jours fériés et dates qui changent les habitudes, en France. */
export function holiday(date: string): string | null {
  const y = utc(date).getUTCFullYear(), fixed: Record<string, string> = { '01-01': "jour de l'An", '02-14': 'Saint-Valentin', '05-01': '1er Mai', '05-08': '8 Mai', '07-14': '14 Juillet', '08-15': '15 août', '11-01': 'Toussaint', '11-11': '11 Novembre', '12-24': 'réveillon de Noël', '12-25': 'Noël', '12-31': 'réveillon du Nouvel An' };
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  const easter = `${y}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`, moving: Record<number, string> = { 0: 'Pâques', 1: 'lundi de Pâques', 39: 'Ascension', 49: 'Pentecôte', 50: 'lundi de Pentecôte' };
  return fixed[date.slice(5)] ?? moving[daysBetween(easter, date)] ?? null;
}

const mean = (list: [value: number, weight: number][]) => { const w = list.reduce((a, [, x]) => a + x, 0); return w ? list.reduce((a, [v, x]) => a + v * x, 0) / w : 0; };

/** `null` tant que l'historique est trop court. */
export function forecast(days: DayLog[], date: string, perServer: number, booked = 0): Forecast | null {
  const past = days.filter((d) => d.date < date && !d.skip && d.groups > 0); if (past.length < ENOUGH) return null;
  const age = (d: DayLog) => daysBetween(d.date, date) / 7, same = past.filter((d) => weekday(d.date) === weekday(date) && age(d) <= WEEKS);
  /* Ouvert les autres jours, jamais celui-ci, sur deux semaines au moins : c'est le jour de fermeture. */
  const closed = !same.length && daysBetween(past[0].date, past.at(-1)!.date) >= 14, used = same.length ? same : past.slice(-14), w = (d: DayLog) => FADE ** age(d);
  const base = { date, samples: used.length, booked, holiday: holiday(date) };
  if (closed && !booked) return { ...base, from: 'closed', samples: 0, covers: 0, low: 0, high: 0, peak: 0, noon: null, evening: null };
  const usual = mean(used.map((d) => [d.covers, w(d)])), spread = Math.sqrt(mean(used.map((d) => [(d.covers - usual) ** 2, w(d)])));
  /* Peu de journées : la marge reste large, même si elles se ressemblent. */
  const margin = Math.max(spread * 1.3, usual * (same.length >= 4 ? 0.08 : same.length >= 2 ? 0.2 : 0.35)), covers = Math.max(usual, booked), grow = usual ? covers / usual : 1;
  const hours = new Map<number, number>(); for (const d of used) for (const [h, x] of hoursOf(d)) hours.set(h, (hours.get(h) ?? 0) + x[1] * w(d));
  const shift = (noon: boolean): Shift | null => { const on = used.filter((d) => presentAt(d, noon) > 0); if (on.length * 2 < used.length) return null; const present = Math.round(mean(on.map((d) => [presentAt(d, noon), w(d)])) * grow); return { present, servers: Math.max(1, Math.ceil(present / perServer)) }; };
  return { ...base, from: same.length ? 'same' : 'all', covers: Math.round(covers), low: Math.max(booked, Math.round(covers - margin)), high: Math.round(covers + margin), peak: [...hours].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0, noon: shift(true), evening: shift(false) };
}

/** Clients déjà réservés pour une date, d'après l'agenda de l'accueil. */
export const bookedOn = (s: State, date: string) => s.bookings.filter((b) => serviceDate(s, b.at) === date).reduce((a, b) => a + b.size, 0);
export const forecastFor = (s: State, date: string) => forecast(s.days, date, s.settings.perServer, bookedOn(s, date));
export const nextDays = (s: State, n = 7) => Array.from({ length: n }, (_, i) => forecastFor(s, addDays(serviceDate(s), i)));

/** Erreur moyenne si on avait prévu chacun des derniers jours avec ce qu'on savait la veille. */
export function accuracy(days: DayLog[], n = 14): { error: number; days: number } | null {
  const tries = days.filter((d) => !d.skip && d.groups > 0).slice(-n).flatMap((d) => { const f = forecast(days, d.date, 20); return f?.from === 'same' ? [Math.abs(f.covers - d.covers) / d.covers] : []; });
  return tries.length >= 5 ? { error: tries.reduce((a, b) => a + b, 0) / tries.length, days: tries.length } : null;
}
