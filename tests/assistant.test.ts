import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { guestView } from '../src/domain/access';
import { answer, nameDay } from '../src/domain/assistant';
import { Engine, newState, upgrade } from '../src/domain/engine';
import { accuracy, forecast, forecastFor, holiday } from '../src/domain/forecast';
import { addDays, newDay, serviceDate, weekday, type DayLog } from '../src/domain/journal';
import { TEMPLATES } from '../src/domain/layout';
import type { State } from '../src/domain/types';

/** Vendredi 15 janvier 2027, 20 h, vrai service. */
const NOW = '2027-01-15';
function real(now = 20 * 3600) { const s = newState(TEMPLATES.bistrot, { demo: false, now }); s.day0 = NOW; s.today = newDay(serviceDate(s), false); return new Engine(s, () => 0.5); }
/** Journée simple : tout se passe entre 20 h et 21 h. */
const day = (date: string, covers: number, wait = 120, o: Partial<DayLog> = {}): DayLog => ({ ...newDay(date, false), groups: covers / 2, covers, revenue: covers * 28, visits: covers / 2, wait: (covers / 2) * wait, stays: covers / 2, stay: covers * 2400, hours: { 20: [covers, Math.min(44, covers), 0, covers / 2, (covers / 2) * wait] }, tables: { 1: [covers / 4, (covers / 4) * wait, 0], 2: [covers / 4, (covers / 4) * wait, 0] }, servers: 2, ...o });
const weeks = (n: number, covers: (wd: number, i: number) => number) => Array.from({ length: n * 7 }, (_, i) => addDays(NOW, i - n * 7)).flatMap((d, i) => { const c = covers(weekday(d), i); return c ? [day(d, c)] : []; });
const withDays = (days: DayLog[]): State => Object.assign(real().state, { days });

describe('historique', () => {
  it('compte clients, attentes, ventes, durées et file, une seule fois', () => {
    const e = real(); e.dispatch({ type: 'seat', table: 2, guests: 3 }); e.tick(120); e.dispatch({ type: 'visit', table: 2 }); e.tick(3480); e.dispatch({ type: 'leave', table: 2 }); e.tick(60);
    expect(e.state.today).toMatchObject({ date: NOW, sim: false, groups: 1, covers: 3, revenue: 84, visits: 1, wait: 120, stays: 1, stay: 3600 }); expect(e.state.today.hours[20]).toEqual([3, 3, 0, 1, 120]);
    for (const t of e.state.tables) e.dispatch({ type: 'seat', table: t.id, guests: 1 });
    e.dispatch({ type: 'queueAdd', name: 'A', size: 2 }); e.dispatch({ type: 'queueAdd', name: 'B', size: 2 }); e.tick(300); e.dispatch({ type: 'leave', table: 1 }); e.dispatch({ type: 'clean', table: 1 }); e.dispatch({ type: 'queueSeat', party: e.state.queue[0].id }); e.dispatch({ type: 'queueRemove', party: e.state.queue[0].id });
    expect(e.state.today).toMatchObject({ queued: 1, queueWait: 300, gone: 1 }); expect(JSON.stringify(e.state.today)).not.toMatch(/"A"|"B"/);
  });
  it('reste exact après une annulation', () => { const e = real(); e.dispatch({ type: 'seat', table: 2, guests: 2 }); e.tick(3000); e.dispatch({ type: 'leave', table: 2 }); expect(e.state.today.revenue).toBe(56); e.dispatch({ type: 'undo' }); e.tick(10); expect(e.state.today).toMatchObject({ revenue: 0, covers: 2, stays: 0 }); e.dispatch({ type: 'leave', table: 2 }); expect(e.state.today).toMatchObject({ revenue: 56, groups: 1, stays: 1 }); });
  it('range la nuit avec la veille, puis change de jour à 5 h', () => { const e = real(23.5 * 3600); e.dispatch({ type: 'seat', table: 2, guests: 2 }); e.tick(3600); e.dispatch({ type: 'leave', table: 2 }); expect(e.state.today).toMatchObject({ date: NOW, revenue: 56 }); e.tick(5 * 3600); expect(e.state.today).toMatchObject({ date: addDays(NOW, 1), groups: 0 }); expect(e.state.days.map((d) => d.date)).toEqual([NOW]); });
  it('survit à une remise à zéro et à un nouveau plan, et ne compte pas les jours fermés', () => {
    const e = real(); e.dispatch({ type: 'seat', table: 2, guests: 2 }); e.tick(60); e.dispatch({ type: 'reset' }); e.dispatch({ type: 'seat', table: 3, guests: 4 }); expect(e.state.today.covers).toBe(6); e.dispatch({ type: 'layout', layout: TEMPLATES.bistrot, empty: true }); expect(e.state.today.covers).toBe(6);
    e.tick(3 * 86400); expect(e.state.days).toHaveLength(1);
  });
  it('complète un ancien service sans historique', () => { const old = JSON.parse(JSON.stringify(real().state)); for (const k of ['days', 'today', 'seen', 'day0']) delete old[k]; delete old.settings.perServer; const s = upgrade(old); expect(s).toMatchObject({ days: [], settings: { perServer: 20 } }); new Engine(s).tick(60); });
  it('ne montre rien au client', () => { const v = guestView(newState(), 4); expect(v.days).toEqual([]); expect(v.today.covers).toBe(0); });
  it('invente des journées cohérentes pour la démonstration', () => { const s = newState(); expect(s.days).toHaveLength(42); for (const d of s.days) { const h = Object.values(d.hours), t = Object.values(d.tables); expect(d.sim).toBe(true); expect(h.reduce((a, x) => a + x[0], 0)).toBe(d.covers); expect(t.reduce((a, x) => a + x[0], 0)).toBe(d.visits); expect(t.reduce((a, x) => a + x[1], 0)).toBe(d.wait); expect(t.reduce((a, x) => a + x[2], 0)).toBe(d.late); } expect(answer(s, 'Pourquoi samedi était lent ?')).toMatchObject({ sim: true, title: expect.stringContaining('plus lent que vos autres samedis') }); });
});
describe('prévision', () => {
  it('attend trois journées', () => { expect(forecast([day('2027-01-10', 40), day('2027-01-11', 40)], NOW, 20)).toBeNull(); expect(answer(withDays([]), 'Combien de serveurs demain ?').title).toContain('pas encore assez'); });
  it('suit le jour de la semaine et conseille l\'équipe', () => { const d = weeks(5, (wd) => (wd === 5 ? 80 : 24)); expect(forecast(d, '2027-01-16', 20)).toMatchObject({ from: 'same', covers: 80, peak: 20, noon: null, evening: { present: 44, servers: 3 } }); expect(forecast(d, '2027-01-18', 20)).toMatchObject({ covers: 24, evening: { servers: 2 } }); expect(accuracy(d)!.error).toBeLessThan(0.01); });
  it('repère le jour de fermeture, sauf s\'il y a des réservations', () => { const d = weeks(4, (wd) => (wd === 0 ? 0 : 40)); expect(forecast(d, '2027-01-18', 20)!.from).toBe('closed'); expect(forecast(d, '2027-01-18', 20, 12)!.from).toBe('all'); });
  it('tient compte des réservations et des jours écartés', () => { const d = weeks(4, () => 40); expect(forecast(d, '2027-01-16', 20, 90)).toMatchObject({ covers: 90, low: 90 }); d.at(-7)!.skip = true; d.at(-7)!.covers = 900; expect(forecast(d, d.at(-7)!.date, 20)!.covers).toBe(40); expect(forecast(d, addDays(d.at(-7)!.date, 7), 20)!.covers).toBe(40); });
  it('lit les réservations de l\'accueil', () => { const e = real(); e.state.days = weeks(4, () => 4); e.dispatch({ type: 'bookingAdd', name: 'Nora', size: 15, at: 19 * 3600 }); expect(forecastFor(e.state, addDays(NOW, 1))!.booked).toBe(15); expect(forecastFor(e.state, NOW)!.booked).toBe(0); });
  it('connaît les dates particulières', () => { expect(holiday('2027-03-29')).toBe('lundi de Pâques'); expect(holiday('2027-05-06')).toBe('Ascension'); expect(holiday('2026-04-05')).toBe('Pâques'); expect(holiday('2027-07-14')).toBe('14 Juillet'); expect(holiday('2027-03-02')).toBeNull(); });
});
describe('assistant', () => {
  const sat = '2027-01-09', base = weeks(5, (wd) => (wd === 5 ? 60 : 40)), swap = (o: Partial<DayLog>, covers = 60, wait = 120) => withDays(base.map((d) => (d.date === sat ? day(sat, covers, wait, o) : d)));
  it('explique un samedi lent par ce qui a changé', () => { const a = answer(swap({ servers: 1 }, 80, 300), 'Pourquoi samedi était lent ?'); expect(a.title).toBe('Samedi 9 janvier était plus lent que vos autres samedis : 5 min d\'attente contre 2 min.'); expect(a.points.join(' ')).toMatch(/Équipe plus chargée : 44 clients.*contre 22.*Plus de monde : 80 clients contre 60/s); expect(a.advice).toContain('il en fallait 3'); expect(a.sim).toBe(false); });
  it('dit quand ce n\'était pas lent, ou surtout calme', () => { expect(answer(withDays(base), 'pourquoi samedi etait lent').title).toContain('n\'était pas plus lent'); expect(answer(swap({}, 30), 'Pourquoi samedi était lent ?').title).toContain('plus calme'); });
  it('dit ce qui manque', () => { expect(answer(swap({ servers: null }, 80, 300), 'Pourquoi samedi était lent ?').missing[0]).toContain('serveurs n\'est pas noté'); expect(answer(withDays(base.filter((d) => d.date !== sat)), 'Pourquoi samedi était lent ?').title).toContain('aucune mesure'); expect(answer(withDays([day(sat, 60)]), 'Pourquoi samedi était lent ?').missing.join()).toContain('au moins 3 autres'); });
  it('comprend les dates', () => { const s = withDays(base), t = (q: string) => answer(s, q).title; expect(t('Combien de clients hier ?')).toContain('jeudi 14 janvier'); expect(t('bilan du samedi 2 janvier')).toContain('samedi 2 janvier'); expect(t('ventes du 20/12')).toContain('dimanche 20 décembre'); expect(t('Combien de serveurs samedi prochain ?')).toContain('Samedi 16 janvier : prévoyez 3 serveurs'); expect(t('bilan de la semaine dernière')).toMatch(/^La semaine dernière : 300 clients/); expect(nameDay('2027-01-01')).toBe('vendredi 1er janvier'); });
  it('refuse de classer les serveurs', () => { for (const q of ['Quel serveur est le plus lent ?', 'Qui est le meilleur serveur', 'Classement des serveuses', 'Karim est-il rapide ?']) expect(answer(withDays(base), q).title).toContain('ne compare pas'); expect(answer(withDays(base), 'Combien de serveurs samedi ?').title).toContain('prévoyez'); });
  it('avoue ne pas comprendre', () => { for (const q of ['Quelle est la capitale du Pérou ?', "Fait-il beau aujourd'hui ?", '', '???']) expect(answer(withDays(base), q).known).toBe(false); });
  it('répond à tout sans erreur, avec ou sans historique', () => { for (const s of [withDays([]), withDays([day(sat, 60)]), newState()]) for (const q of ['Quel jour marche le mieux ?', 'Quelles tables attendent le plus ?', "L'heure de pointe ?", 'les avis', 'la file', 'bilan', 'combien de temps restent les clients', 'compare vendredi et samedi', 'prévision', 'combien de serveurs hier', 'les mardis', 'ce mois-ci']) { const a = answer(s, q); expect(a.known).toBe(true); expect(JSON.stringify(a)).not.toMatch(/NaN|undefined|Infinity/); } });
});

describe('IA externe', () => {
  let api: Server | undefined; afterEach(() => { api?.close(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
  it('reste éteinte sans clé', async () => { vi.stubEnv('ANTHROPIC_API_KEY', ''); vi.resetModules(); const { aiOn, askAi } = await import('../server/ai'); expect(aiOn).toBe(false); expect(await askAi(newState(), 'x')).toHaveProperty('error'); });
  it('envoie des totaux sans nom, et respecte la limite', async () => {
    const got: { model: string; messages: { content: string }[] }[] = []; let status = 200; vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {});
    api = createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)).on('end', () => { got.push(JSON.parse(b)); r.writeHead(status, { 'content-type': 'application/json' }); r.end(JSON.stringify(status === 200 ? { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text: 'Bonjour' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } } : { type: 'error', error: { type: 'authentication_error', message: 'non' } })); }); });
    await new Promise<void>((ok) => api!.listen(0, '127.0.0.1', ok)); for (const [k, v] of Object.entries({ ANTHROPIC_API_KEY: 'cle', ANTHROPIC_BASE_URL: `http://127.0.0.1:${(api.address() as AddressInfo).port}`, AI_MODEL: '', AI_MAX_PER_DAY: '2' })) vi.stubEnv(k, v);
    vi.resetModules(); const { askAi } = await import('../server/ai'), e = real(); e.state.days = weeks(5, () => 40); e.dispatch({ type: 'queueAdd', name: 'Yasmine', size: 2 }); e.dispatch({ type: 'bookingAdd', name: 'Nora', size: 2, at: 79000 });
    expect(await askAi(e.state, 'Ça va ?')).toEqual({ text: 'Bonjour' }); expect(got[0].model).toBe('claude-opus-5-6'); expect(got[0].messages[0].content).toContain('2027-01-09'); expect(JSON.stringify(got[0])).not.toMatch(new RegExp(`Yasmine|Nora|${e.state.layout.name}`));
    status = 401; expect(await askAi(e.state, 'x')).toEqual({ error: expect.stringContaining('clé') }); expect(await askAi(e.state, 'x')).toEqual({ error: expect.stringContaining('Limite de 2') }); expect(got).toHaveLength(2);
  });
});
