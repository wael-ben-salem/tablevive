import type { DayLog, Seen } from './journal';
import type { Layout } from './layout';
import type { Dish, Menu } from './menu';

export type TableStatus = 'free' | 'busy' | 'dirty';
export type CallKind = 'serveur' | 'addition' | 'eau' | 'pain';
export type Mood = 'good' | 'ok' | 'bad';
export interface Call { kind: CallKind; at: number; byGuest: boolean; pay?: 'carte' | 'especes'; split?: number }

/** Toutes les heures sont en secondes depuis minuit, sur l'horloge du service. */
export interface Table {
  id: number; seats: number; status: TableStatus;
  since: number; guests: number;
  visitedAt: number | null; lastVisitAt: number;
  /** Passages de l'équipe depuis l'arrivée de ces clients. */
  visits: number;
  phase: number; phaseAt: number;
  call: Call | null; claimedBy: string | null;
  heldFor: number | null;
  warned: boolean; escalated: boolean;
  /** Table menée à la main : la simulation n'y touche pas. */
  manual: boolean;
  /** Prochain événement de la simulation. */
  nextAt: number | null;
  /** La caméra hésite : à vérifier par un humain. */
  check: boolean;
  /** Avis donné avant le départ, une fois par groupe. */
  mood: Mood | null;
  /** Objet laissé par les derniers clients, vu par la caméra. */
  forgotten: string | null;
  /** Client déçu : quelqu'un doit aller le voir. */
  unhappy: boolean;
}
export interface Party { id: number; name: string; size: number; at: number; status: 'waiting' | 'notified' | 'absent'; table: number | null; notifiedAt: number; seatAt: number;
  /** Jeton secret du téléphone qui s'est inscrit, ou de la saisie à l'accueil. */
  code: string;
  /** Le client a répondu « J'arrive ». */
  coming: boolean;
  sms: 'none' | 'planned' | 'sent' | 'failed';
  /** Heure réservée, pour une réservation. */
  booked: number | null;
}
export interface Booking { id: number; name: string; size: number; at: number }
export interface Frame { at: number; cells: string }
export interface Settings { delay: number; escalate: number; mealMinutes: [number, number, number]; currency: string; ticket: number; sound: boolean; rush: 'calme' | 'normal' | 'rush';
  /** Clients présents en même temps qu'un serveur peut suivre : sert au conseil sur l'équipe. */
  perServer: number }
export interface Stats { revenue: number; covers: number; late: number; turns: number; waits: number[]; moods: Record<Mood, number>; byTable: Record<number, { n: number; wait: number; late: number; /** Groupes repartis, secondes à table et passages, cumulés. */ stays: number; time: number; visits: number }> }
export interface LogLine { at: number; text: string }
export interface Message { at: number; to: string; text: string }
/** -1 : indisponible, 0 : reçu, 1 : en préparation, 2 : prêt, 3 : servi. Nom et prix sont ceux vus par le client. */
export interface OrderLine { dish: number; name: string; price: number; qty: number; bar: boolean; alcohol: boolean; step: -1 | 0 | 1 | 2 | 3; at: number }
export interface Order { id: number;
  /** Choisie par le téléphone : un envoi répété ne crée pas une deuxième commande. */
  key: string;
  table: number;
  /** Heure d'installation du groupe, pour ne jamais montrer sa commande au groupe suivant. */
  since: number;
  at: number; lines: OrderLine[]; note: string;
  /** Commande de la simulation. */
  auto: boolean }
export interface State {
  now: number; speed: number; auto: boolean; demo: boolean; opening: boolean;
  layout: Layout; tables: Table[]; queue: Party[]; log: LogLine[]; messages: Message[];
  bookings: Booking[];
  /** Une image du service toutes les deux minutes, une lettre par table. */
  history: Frame[];
  menu: Menu; orders: Order[]; orderNo: number;
  seq: number; nextArrival: number; stats: Stats; settings: Settings; week: [sales: number, hours: number][];
  /** Historique : date du premier minuit de `now`, journée en cours, journées finies. */
  day0: string; today: DayLog; days: DayLog[]; seen: Seen;
}
export interface Reading { id: number; guests: number; plates?: number; confidence?: number; /** Objets personnels vus à cette table, parmi OBJECTS. */ left?: string[] }
export const OBJECTS = ['sac', 'parapluie', 'ordinateur', 'téléphone'];
export type Action =
  | { type: 'seat'; table: number; guests: number; auto?: boolean }
  | { type: 'visit' | 'leave' | 'clean' | 'uncall' | 'checked' | 'found'; table: number }
  | { type: 'claim'; table: number; by: string }
  | { type: 'phase'; table: number; phase: number }
  | { type: 'call'; table: number; kind: CallKind; pay?: 'carte' | 'especes'; split?: number; auto?: boolean }
  | { type: 'feedback'; table: number; mood: Mood }
  | { type: 'order'; table: number; key: string; lines: { dish: number; qty: number; price: number }[]; note?: string; auto?: boolean }
  | { type: 'orderCancel'; table: number; key: string }
  | { type: 'orderStep'; order: number; lines: number[]; step: -1 | 0 | 1 | 2 }
  | { type: 'serve'; table: number }
  | { type: 'menuOpen'; value: boolean }
  | { type: 'dishSave'; dish: Dish }
  | { type: 'dishRemove'; dish: number }
  | { type: 'dishMove'; dish: number; down: boolean }
  | { type: 'dishSoldOut'; dish: number; value: boolean }
  | { type: 'queueAdd'; name: string; size: number; code?: string }
  | { type: 'queueLeave' | 'coming'; code: string }
  | { type: 'bookingAdd'; name: string; size: number; at: number }
  | { type: 'bookingRemove'; booking: number }
  | { type: 'queueSeat' | 'queueRemove'; party: number; auto?: boolean }
  | { type: 'speed'; value: number }
  | { type: 'auto'; value: boolean }
  | { type: 'setting'; key: string; value: unknown }
  | { type: 'week'; day: number; field: 0 | 1; value: number }
  | { type: 'day'; date: string; servers?: number | null; skip?: boolean }
  | { type: 'layout'; layout: Layout; empty?: boolean }
  | { type: 'detect'; tables: Reading[] }
  | { type: 'undo' | 'reset' };
export interface Notice { text: string; level: 'info' | 'alert';
  /** Absent : pour la salle. */
  to?: 'kitchen' }

export const SERVERS = ['Lina', 'Karim', 'Sofia'];
export const PHASES = ['Installés', 'Commande prise', 'Plats servis', 'Dessert', 'Addition'];
export const CALL_LABEL: Record<CallKind, string> = { serveur: 'Appelle un serveur', addition: "Demande l'addition", eau: "Demande de l'eau", pain: 'Demande du pain' };
