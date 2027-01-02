/* Assistant du patron : comprend une question simple et répond avec les chiffres enregistrés. Sans IA externe, donc gratuit et sans envoi de données. */
import { accuracy, ENOUGH, forecastFor, holiday, hoursOf, isNoon, nextDays, presentAt, usable, type Forecast } from './forecast';
import { addDays, serviceDate, utc, weekday, type DayLog } from './journal';
import { SERVERS, type State } from './types';

export interface Fact { label: string; value: string; usual?: string }
export interface Answer {
  /** Faux : la question n'est pas comprise. */
  known: boolean; title: string; points: string[]; facts: Fact[]; advice?: string;
  /** Ce que les chiffres ne permettent pas de dire. */
  missing: string[]; source: string; sim: boolean;
}
export const EXAMPLES = ['Pourquoi samedi était lent ?', 'Combien de serveurs samedi prochain ?', 'Quel jour marche le mieux ?', 'Quelles tables attendent le plus ?', "Quelle est l'heure de pointe ?"];

/* ---------- Mise en mots ---------- */
const DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const nameDay = (date: string) => { const d = utc(date); return `${DAYS[weekday(date)]} ${d.getUTCDate() === 1 ? '1er' : d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
const up = (s: string) => s[0].toUpperCase() + s.slice(1);
const num = (n: number) => Math.round(n).toLocaleString('fr-FR');
const many = (n: number, one: string, more = one + 's') => `${num(n)} ${Math.abs(n) >= 2 ? more : one}`;
const min = (s: number) => { const n = Math.round(s); return n < 60 ? `${n} s` : `${Math.floor(n / 60)} min${n % 60 ? ' ' + String(n % 60).padStart(2, '0') : ''}`; };
const long = (s: number) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const pct = (x: number) => `${Math.round(x * 100)}\u00a0%`;
const slot = (h: number) => `entre ${h} h et ${(h + 1) % 24} h`;
const list = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} et ${a.at(-1)}`);

/* ---------- Mesures ---------- */
const sum = (a: DayLog[], f: (d: DayLog) => number) => a.reduce((x, d) => x + f(d), 0);
/** Plusieurs journées réunies : totaux, et moyennes pondérées par le nombre de groupes. */
function measure(a: DayLog[]) {
  const n = a.length || 1, visits = sum(a, (d) => d.visits), groups = sum(a, (d) => d.groups), stays = sum(a, (d) => d.stays), staffed = a.filter((d) => d.servers);
  return {
    covers: sum(a, (d) => d.covers) / n, revenue: sum(a, (d) => d.revenue) / n, gone: sum(a, (d) => d.gone) / n,
    wait: visits ? sum(a, (d) => d.wait) / visits : null, late: groups ? sum(a, (d) => d.late) / groups : 0, stay: stays ? sum(a, (d) => d.stay) / stays : null,
    load: staffed.length ? sum(staffed, (d) => presentAt(d) / d.servers!) / staffed.length : null,
    rush: sum(a, (d) => (d.covers ? Math.max(0, ...hoursOf(d).map(([, x]) => x[0])) / d.covers : 0)) / n,
  };
}
const waitBy = (a: DayLog[]) => { const m = new Map<number, [n: number, wait: number, late: number]>(); for (const d of a) for (const [id, [n, w, l]] of Object.entries(d.tables)) { const x = m.get(+id) ?? [0, 0, 0]; m.set(+id, [x[0] + n, x[1] + w, x[2] + l]); } return [...m].filter(([, x]) => x[0]).map(([id, [n, w, late]]) => ({ id, n, wait: w / n, late })).sort((x, y) => y.wait - x.wait); };

/* ---------- Période demandée ---------- */
type When = { kind: 'day'; date: string } | { kind: 'range'; from: string; to: string; label: string };
export const plain = (q: string) => q.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
const FLAT = MONTHS.map(plain);
function spans(q: string, today: string, future: boolean): When[] {
  const out: { at: number; w: When }[] = [], add = (at: number, w: When) => out.push({ at, w }), day = (at: number, date: string) => add(at, { kind: 'day', date });
  const near = (m: number, d: number) => { const y = utc(today).getUTCFullYear(), make = (k: number) => { const t = new Date(Date.UTC(y + k, m, d)); return t.getUTCMonth() === m ? t.toISOString().slice(0, 10) : null; }; const c = [-1, 0, 1].flatMap((k) => make(k) ?? []); return future ? c.find((x) => x >= today) : c.filter((x) => x <= today).at(-1); };
  /* « samedi 26 décembre » et « 26/12 » d'abord, puis effacés pour ne pas relire « samedi » seul. */
  q = q.replace(new RegExp(`(?:(?:${DAYS.join('|')}) )?\\b(\\d{1,2}|1er) (${FLAT.join('|')})\\b`, 'g'), (t, d, m, at) => { const x = near(FLAT.indexOf(m), parseInt(d)); if (x) day(at, x); return ' '.repeat(t.length); });
  q = q.replace(/\b(\d{1,2})\/(\d{1,2})\b/g, (t, d, m, at) => { const x = +m >= 1 && +m <= 12 ? near(+m - 1, +d) : null; if (x) day(at, x); return ' '.repeat(t.length); });
  for (const m of q.matchAll(/\b(avant-hier|hier|aujourd'hui|ce soir|ce midi|apres-demain|demain)\b/g)) day(m.index, addDays(today, { 'avant-hier': -2, hier: -1, demain: 1, 'apres-demain': 2 }[m[1]] ?? 0));
  for (const m of q.matchAll(new RegExp(`\\b(${DAYS.join('|')})(s?)\\b( prochain| qui vient)?`, 'g'))) {
    if (m[2]) continue; const d = DAYS.indexOf(m[1]) - weekday(today);
    day(m.index, future || m[3] ? addDays(today, d < 0 || (d === 0 && m[3]) ? d + 7 : d) : addDays(today, d >= 0 ? d - 7 : d));
  }
  const monday = addDays(today, -weekday(today)), first = today.slice(0, 8) + '01';
  const range = (r: RegExp, from: string, to: string, label: string) => { const m = r.exec(q); if (m) add(m.index, { kind: 'range', from, to, label }); };
  range(/semaine (derniere|passee|precedente)/, addDays(monday, -7), addDays(monday, -1), 'la semaine dernière'); range(/cette semaine/, monday, today, 'cette semaine');
  range(/mois (dernier|passe|precedent)/, addDays(first, -1).slice(0, 8) + '01', addDays(first, -1), 'le mois dernier'); range(/ce mois/, first, today, 'ce mois-ci');
  return out.sort((a, b) => a.at - b.at).map((x) => x.w);
}

/* ---------- Réponses ---------- */
export function answer(s: State, question: string): Answer {
  const q = plain(question), today = serviceDate(s), all = usable(s), now = s.today.date === today && s.today.groups ? s.today : null, cur = s.settings.currency, money = (n: number) => `${num(n)}\u00a0${cur}`;
  const make = (title: string, used: DayLog[], o: Partial<Answer> = {}): Answer => ({ known: true, title, points: [], facts: [], missing: [], sim: used.some((d) => d.sim), source: used.length === 1 ? `Mesures du ${nameDay(used[0].date)}.` : used.length ? `${used.length} journées mesurées, du ${nameDay(used[0].date)} au ${nameDay(used.at(-1)!.date)}.` : '', ...o });
  const short = () => make('Je n\'ai pas encore assez de chiffres.', all, { points: [`Il me faut au moins ${ENOUGH} journées de service mesurées, j'en ai ${all.length}.`, 'L\'historique se remplit tout seul, chaque jour où TableVive tourne.'] });
  const has = (r: RegExp) => r.test(q);

  /* Mesurer chaque salarié en continu serait disproportionné : TableVive ne garde rien par serveur. */
  if (has(new RegExp(`\\b(quel(le)?s?|qui|meilleure?s?|pires?|class\\w+|compar\\w+|plus (lente?|rapide)s?)\\b.{0,30}\\b(serveu(r|se)s?|employee?s?|salariee?s?)\\b|\\b(${SERVERS.map(plain).join('|')})\\b`)) && !has(/combien|nombre|faut/))
    return make('TableVive ne compare pas les serveurs entre eux.', [], { points: ['En France, la surveillance continue des salariés est très encadrée. Les mesures sont donc gardées par table et par heure, jamais par personne.'], advice: 'Demandez plutôt « Quelles tables attendent le plus ? » : la réponse aide à mieux répartir la salle.' });

  const past = has(/\b(etait|avait|avions|etions|a ete|ont|avons|j'ai|dernier|derniere|hier|pourquoi)\b/), ahead = has(/prevision|prevoir|prevu|prevois|demain|prochain|qui vient|attendre|(serai?|seront|serons|aurai?|auront|aurons|faudra|faut-il|faut il)\b/) || (has(/(combien|nombre) de (serveu|personnel)/) && !past);
  const when = spans(q, today, ahead), one = when.find((w) => w.kind === 'day'), span = when.find((w) => w.kind === 'range');
  const find = (date: string) => (date === today ? now : s.days.find((d) => d.date === date && d.groups > 0) ?? null);
  const none = (date: string) => make(`Je n'ai aucune mesure pour le ${nameDay(date)}.`, [], { points: date === today ? ["La journée n'a pas encore commencé, ou aucun client n'est encore installé."] : [all.length ? `Mes chiffres vont du ${nameDay(all[0].date)} au ${nameDay(all.at(-1)!.date)}.` : "L'historique est encore vide.", 'TableVive ne tournait pas ce jour-là, ou le restaurant était fermé.'] });
  /** Journées dont on parle, sans période : les sept dernières. */
  const plural = DAYS.findIndex((d) => has(new RegExp(`\\b(${d}s|(le|chaque) ${d} en general)\\b`)));
  const scope = (): { used: DayLog[]; label: string } => {
    if (one) { const d = find(one.date); return { used: d ? [d] : [], label: `le ${nameDay(one.date)}` }; }
    if (span) return { used: [...all, ...(now ? [now] : [])].filter((d) => d.date >= span.from && d.date <= span.to), label: span.label };
    if (plural >= 0) return { used: all.filter((d) => weekday(d.date) === plural), label: `les ${DAYS[plural]}s` };
    return { used: all.slice(-7), label: 'sur les 7 dernières journées' };
  };

  /** « Et vendredi ? », « les samedis » : une période seule demande un bilan. */
  const bare = (one || span || plural >= 0) && !q.replace(new RegExp(`\\b((${DAYS.join('|')})s?|${FLAT.join('|')}|aujourd'hui|hier|avant-hier|ce soir|ce midi|cette|semaine|ce|mois|derniere?|passee?|precedente?|et|le|la|les|du|de|pour|\\d+|1er)\\b`, 'g'), '').replace(/[^a-z]/g, '');

  if (ahead) return plan();
  if (has(/compar|par rapport|difference| vs /)) {
    const pair = when.filter((w) => w.kind === 'day').map((w) => w.date); if (pair.length >= 2) return versus(pair[0], pair[1]); if (one) return why(one.date, 'service');
  }
  if (has(/table/) && has(/oubli|atten|pire|moins bien|lent|retard|probleme/)) return tables();
  if (has(/pourquoi|lent|ralenti|retard|attente|attend|probleme|mal passe|s'est passe/)) {
    const d = one ? one.date : all.at(-1)?.date; if (!d) return short();
    if (span || plural >= 0) return review(); return why(d, has(/vente|chiffre|recette|client|monde|vide|calme|affluence/) ? 'sales' : 'service');
  }
  if (has(/heure|pointe|a quel moment/)) return hours();
  if (has(/avis|satisf|content|decu/)) return moods();
  if (has(/file|repartis|partis sans|abandon/)) return line();
  if (has(/(meilleur|pire|quels?|plus|moins) .*jour|jour.*(mieux|plus|moins)/)) return best();
  if (has(/duree|combien de temps|repas|restent/)) return stays();
  if (has(/serveur|equipe|personnel/)) return staff();
  if (has(/vente|chiffre|recette|gagne|argent|client|couvert|monde|affluence|bilan|resume|semaine|mois|comment|service/) || bare) return review();
  return { known: false, title: 'Je n\'ai pas compris cette question.', points: ['Je sais répondre sur les ventes, les clients, les attentes, les tables, les heures, les avis, la file d\'attente et le nombre de serveurs à prévoir.', `Essayez par exemple « ${EXAMPLES[0]} »`], facts: [], missing: [], source: '', sim: false };

  /** Compare une journée à ses semblables et cite seulement ce qui s'écarte vraiment. */
  function why(date: string, about: 'service' | 'sales'): Answer {
    const d = find(date); if (!d) return none(date);
    const others = all.filter((x) => x.date !== date), twins = others.filter((x) => weekday(x.date) === weekday(date)).slice(-8), ref = twins.length >= 2 ? twins : others.length >= ENOUGH ? others.slice(-14) : [], usual = twins.length >= 2 ? `vos autres ${DAYS[weekday(date)]}s` : 'vos autres journées', name = up(nameDay(date));
    const a = measure([d]), b = measure(ref), on = ref.length > 0, sim = d.sim || ref.some((x) => x.sim), o: Partial<Answer> = { sim, source: `Mesures du ${nameDay(date)}${on ? `, comparées à ${usual} (${ref.length})` : ''}.`, missing: [] }, miss = o.missing!;
    o.facts = [{ label: 'Attente avant le premier passage', value: a.wait == null ? '–' : min(a.wait), usual: on && b.wait != null ? min(b.wait) : undefined }, { label: 'Groupes servis en retard', value: pct(a.late), usual: on ? pct(b.late) : undefined }, { label: 'Clients', value: num(a.covers), usual: on ? num(b.covers) : undefined }, { label: 'Ventes estimées', value: money(a.revenue), usual: on ? money(b.revenue) : undefined }];
    if (date === today) miss.push('La journée n\'est pas finie : ses totaux vont encore monter.');
    if (!on) { miss.push(`Il me faut au moins ${ENOUGH} autres journées pour dire si c'est inhabituel.`); return make(`${name} : ${a.wait == null ? 'aucun passage enregistré' : `${min(a.wait)} d'attente en moyenne`}.`, [d], o); }
    const more = (x: number, y: number) => (y ? x / y - 1 : 0), fest = holiday(date), crowd = more(a.covers, b.covers);
    const slower = a.wait != null && b.wait != null && ((a.wait > b.wait * 1.1 && a.wait - b.wait > 15) || a.late > b.late + 0.04), quiet = crowd < -0.12 && date !== today;
    if (fest) o.points = [`C'était une date particulière : ${fest}.`];

    if (about === 'sales' || (!slower && quiet)) {
      const pts = [`${many(a.covers, 'client')} contre ${num(b.covers)} d'habitude (${crowd >= 0 ? '+' : ''}${pct(crowd)}).`], gaps = [...new Set([...hoursOf(d).map(([h]) => h), ...ref.flatMap((x) => hoursOf(x).map(([h]) => h))])].map((h) => ({ h, gap: (d.hours[h]?.[0] ?? 0) - sum(ref, (x) => x.hours[h]?.[0] ?? 0) / ref.length })).sort((x, y) => (crowd < 0 ? x.gap - y.gap : y.gap - x.gap));
      if (Math.abs(crowd) > 0.08 && gaps[0] && Math.abs(gaps[0].gap) >= 3) pts.push(`L'écart se voit surtout ${slot(gaps[0].h)} : ${many(Math.abs(gaps[0].gap), 'client')} de ${gaps[0].gap < 0 ? 'moins' : 'plus'}.`);
      if (a.gone >= b.gone + 2) pts.push(`${many(a.gone, 'groupe')} ont quitté la file sans être installés, contre ${num(b.gone)} d'habitude.`);
      miss.push('La météo, les événements du quartier et les vacances ne sont pas dans mes chiffres.', 'Les ventes sont estimées : clients multipliés par le ticket moyen.');
      return make(Math.abs(crowd) <= 0.08 ? `${name} était dans la moyenne.` : `${name} était plus ${crowd < 0 ? 'calme' : 'chargé'} que ${usual}.`, [d], { ...o, points: [...(o.points ?? []), ...pts] });
    }
    if (!slower) return make(`${name} n'était pas plus lent que ${usual}.`, [d], { ...o, points: [...(o.points ?? []), `L'attente moyenne était de ${min(a.wait ?? 0)}, contre ${min(b.wait ?? 0)} d'habitude.`, ...worst(d)] });

    const causes: { weight: number; text: string; advice?: string }[] = [], top = [...hoursOf(d)].sort((x, y) => y[1][0] - x[1][0])[0], present = presentAt(d), need = Math.ceil(present / s.settings.perServer);
    if (a.load != null && b.load != null && more(a.load, b.load) >= 0.1) causes.push({ weight: more(a.load, b.load) * 1.3, text: `Équipe plus chargée : ${num(a.load)} clients par serveur au plus fort, contre ${num(b.load)} d'habitude.`, advice: need > d.servers! ? `Avec votre repère de ${s.settings.perServer} clients par serveur, il en fallait ${need} au plus fort, et vous en aviez ${d.servers}.` : undefined });
    if (crowd >= 0.1) causes.push({ weight: crowd, text: `Plus de monde : ${many(a.covers, 'client')} contre ${num(b.covers)} d'habitude (+${pct(crowd)}).` });
    if (top && more(a.rush, b.rush) >= 0.15) causes.push({ weight: more(a.rush, b.rush), text: `Arrivées groupées : ${many(top[1][0], 'client')} ${slot(top[0])}, soit ${pct(a.rush)} de la journée contre ${pct(b.rush)}.`, advice: `Étalez les réservations autour de ${top[0]} h, ou renforcez l'équipe sur ce créneau.` });
    if (a.stay != null && b.stay != null && more(a.stay, b.stay) >= 0.1) causes.push({ weight: more(a.stay, b.stay), text: `Repas plus longs : ${long(a.stay)} contre ${long(b.stay)}. Les tables se libèrent plus tard.` });
    causes.sort((x, y) => y.weight - x.weight);
    if (d.servers == null) miss.push('Le nombre de serveurs n\'est pas noté pour ce jour : je ne peux pas dire si l\'équipe était trop petite.');
    else if (b.load == null) miss.push('Le nombre de serveurs n\'est pas noté pour les autres jours : je ne peux pas comparer l\'équipe.');
    if (causes.length) miss.push('Ce sont des écarts observés en même temps que les retards, pas une preuve de la cause.');
    return make(`${name} était plus lent que ${usual} : ${min(a.wait ?? 0)} d'attente contre ${min(b.wait ?? 0)}.`, [d], { ...o, points: [...(o.points ?? []), ...(causes.length ? causes.slice(0, 3).map((c) => c.text) : ['Je vois le ralentissement, mais aucune cause nette dans les chiffres.']), ...worst(d)], advice: causes.slice(0, 3).find((c) => c.advice)?.advice });
  }
  /** Où et quand l'attente s'est concentrée. */
  function worst(d: DayLog): string[] {
    const out: string[] = [], h = hoursOf(d).filter(([, x]) => x[3] >= 3).sort((x, y) => y[1][4] / y[1][3] - x[1][4] / x[1][3])[0], avg = d.visits ? d.wait / d.visits : 0, t = waitBy([d]).filter((x) => x.n >= 2 && x.wait > avg * 1.3).slice(0, 2);
    if (h && h[1][4] / h[1][3] > avg * 1.1) out.push(`L'attente était la plus longue ${slot(h[0])} : ${min(h[1][4] / h[1][3])} en moyenne.`);
    if (t.length) out.push(`${t.length > 1 ? 'Les tables' : 'La table'} ${list(t.map((x) => `${x.id} (${min(x.wait)})`))} ${t.length > 1 ? 'ont' : 'a'} attendu le plus.`);
    return out;
  }
  function versus(x: string, y: string): Answer {
    const a = find(x), b = find(y); if (!a) return none(x); if (!b) return none(y); const m = measure([a]), n = measure([b]), gap = n.covers ? m.covers / n.covers - 1 : 0;
    return make(`${up(nameDay(x))} a reçu ${Math.abs(gap) < 0.03 ? 'autant de clients que' : `${pct(Math.abs(gap))} de clients de ${gap > 0 ? 'plus' : 'moins'} que`} ${nameDay(y)}.`, [a, b].sort((p, r) => (p.date < r.date ? -1 : 1)), { source: `La seconde valeur est celle du ${nameDay(y)}.`, facts: [{ label: 'Clients', value: num(m.covers), usual: num(n.covers) }, { label: 'Ventes estimées', value: money(m.revenue), usual: money(n.revenue) }, { label: 'Attente avant le premier passage', value: min(m.wait ?? 0), usual: min(n.wait ?? 0) }, { label: 'Groupes servis en retard', value: pct(m.late), usual: pct(n.late) }] });
  }
  function tables(): Answer {
    const { used, label } = scope(); if (!used.length) return one ? none(one.date) : short(); const t = waitBy(used).filter((x) => x.n >= Math.min(3, used.length)); if (t.length < 2) return make('Pas assez de passages enregistrés pour comparer les tables.', used);
    const avg = sum(used, (d) => d.wait) / sum(used, (d) => d.visits), bad = t.filter((x) => x.wait > avg * 1.15).slice(0, 3);
    return make(bad.length ? `${bad.length > 1 ? 'Les tables' : 'La table'} ${list(bad.map((x) => String(x.id)))} ${bad.length > 1 ? 'attendent' : 'attend'} le plus.` : 'Aucune table n\'attend nettement plus que les autres.', used, { points: [`Attente moyenne avant le premier passage ${label} : ${min(avg)}.`], facts: t.slice(0, 5).map((x) => ({ label: `Table ${x.id}`, value: min(x.wait) })), advice: bad.length ? 'Regardez si ces tables sont loin du bar ou peu visibles, et confiez-les à la zone la moins chargée.' : undefined });
  }
  function hours(): Answer {
    const { used, label } = scope(); if (!used.length) return one ? none(one.date) : short(); const m = new Map<number, [number, number, number]>(); for (const d of used) for (const [h, x] of hoursOf(d)) { const o = m.get(h) ?? [0, 0, 0]; m.set(h, [o[0] + x[0], o[1] + x[3], o[2] + x[4]]); }
    const n = used.length, by = [...m].sort((a, b) => b[1][0] - a[1][0]), noon = by.find(([h]) => isNoon(h)), eve = by.find(([h]) => !isNoon(h)), slow = [...m].filter(([, x]) => x[1] >= 3).sort((a, b) => b[1][2] / b[1][1] - a[1][2] / a[1][1])[0];
    return make(`L'heure de pointe est ${slot(by[0][0])}.`, used, { points: [`${up(label)}, ${many(by[0][1][0] / n, 'client')} s'installent à cette heure-là${n > 1 ? ' en moyenne' : ''}.`, ...(noon && eve ? [`Le midi, le plus fort est ${slot(noon[0])} (${num(noon[1][0] / n)}). Le soir, ${slot(eve[0])} (${num(eve[1][0] / n)}).`] : []), ...(slow ? [`L'attente est la plus longue ${slot(slow[0])} : ${min(slow[1][2] / slow[1][1])}.`] : [])] });
  }
  function moods(): Answer {
    const { used, label } = scope(); if (!used.length) return one ? none(one.date) : short(); const [g, k, b] = [0, 1, 2].map((i) => sum(used, (d) => d.moods[i])), n = g + k + b; if (!n) return make(`Aucun avis reçu ${label}.`, used, { advice: 'Le client peut donner son avis par le QR code de sa table, avant de partir.' });
    const bad = [...used].sort((x, y) => y.moods[2] - x.moods[2])[0];
    return make(`${pct(g / n)} des avis sont très satisfaits.`, used, { points: [`${many(n, 'avis', 'avis')} ${label} : ${num(g)} très satisfaits, ${num(k)} corrects, ${many(b, 'déçu')}.`, ...(used.length > 1 && bad.moods[2] >= 2 ? [`Le plus de déçus : ${nameDay(bad.date)} (${bad.moods[2]}).`] : [])] });
  }
  function line(): Answer {
    const { used, label } = scope(); if (!used.length) return one ? none(one.date) : short(); const gone = sum(used, (d) => d.gone), seated = sum(used, (d) => d.queued), w = seated ? sum(used, (d) => d.queueWait) / seated : 0;
    if (!gone && !seated) return make(`Personne n'est passé par la file ${label}.`, used);
    return make(gone ? `${many(gone, 'groupe')} ${gone > 1 ? 'ont' : 'a'} quitté la file sans être installé${gone > 1 ? 's' : ''}.` : 'Aucun groupe n\'a quitté la file.', used, { points: [`${up(label)}, ${many(seated, 'groupe')} de la file ${seated > 1 ? 'ont eu' : 'a eu'} une table, après ${long(w)} d'attente en moyenne.`], missing: gone ? ['Un groupe retiré de la file puis installé à la main ailleurs est compté comme parti.'] : [] });
  }
  function best(): Answer {
    if (all.length < ENOUGH) return short(); const by = DAYS.map((name, i) => { const a = all.filter((d) => weekday(d.date) === i); return { name, n: a.length, ...measure(a) }; }).filter((x) => x.n).sort((a, b) => b.revenue - a.revenue), hi = by[0], lo = by.at(-1)!;
    if (by.length < 2) return short();
    return make(`Le ${hi.name} marche le mieux, le ${lo.name} le moins bien.`, all, { points: [`Ventes estimées : ${money(hi.revenue)} en moyenne le ${hi.name}, contre ${money(lo.revenue)} le ${lo.name}.`], facts: by.map((x) => ({ label: up(x.name), value: `${num(x.covers)} clients` })), missing: by.some((x) => x.n < 2) ? ['Certains jours n\'ont été mesurés qu\'une fois.'] : [] });
  }
  function stays(): Answer {
    const { used, label } = scope(), m = measure(used); if (!used.length) return one ? none(one.date) : short(); if (m.stay == null) return make('Aucun départ enregistré.', used);
    return make(`Un groupe reste ${long(m.stay)} en moyenne.`, used, { points: [`Calculé ${label}, de l'installation au départ, sur ${many(sum(used, (d) => d.stays), 'groupe')}.`] });
  }
  function staff(): Answer {
    const { used, label } = scope(), on = used.filter((d) => d.servers); if (!used.length) return one ? none(one.date) : short(); if (!on.length) return make(`Le nombre de serveurs n'est pas noté ${label}.`, used, { advice: 'Notez-le dans « Compléter mes journées » : je pourrai alors expliquer les retards par la taille de l\'équipe.' });
    const m = measure(on); return make(used.length === 1 ? `Vous aviez ${many(on[0].servers!, 'serveur')} ${label}.` : `Vous aviez ${(sum(on, (d) => d.servers!) / on.length).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} serveurs en moyenne.`, on, { points: [`Cela fait ${many(m.load!, 'client')} par serveur au plus fort. Votre repère est de ${s.settings.perServer}.`] });
  }
  function review(): Answer {
    const { used, label } = scope(); if (!used.length) return one ? none(one.date) : span ? make(`Je n'ai aucune mesure pour ${span.label}.`, []) : short(); const m = measure(used), n = used.length, pre = sum(used, (d) => d.covers), peak = [...used].sort((a, b) => b.covers - a.covers)[0];
    return make(`${up(label)} : ${many(pre, 'client')} et environ ${money(sum(used, (d) => d.revenue))} de ventes.`, used, { points: n > 1 ? [`En moyenne ${many(m.covers, 'client')} par jour. Le plus fort : ${nameDay(peak.date)} (${num(peak.covers)}).`] : [], facts: [{ label: 'Attente avant le premier passage', value: m.wait == null ? '–' : min(m.wait) }, { label: 'Groupes servis en retard', value: pct(m.late) }, { label: 'Durée moyenne à table', value: m.stay == null ? '–' : long(m.stay) }], missing: ['Les ventes sont estimées : clients multipliés par le ticket moyen.', ...(used.includes(now!) ? ['La journée en cours n\'est pas finie.'] : [])] });
  }
  function plan(): Answer {
    if (all.length < ENOUGH) return short();
    if (!one) {
      const week = nextDays(s).filter((f): f is Forecast => !!f && f.from !== 'closed'), top = [...week].sort((a, b) => b.covers - a.covers)[0]; if (!top) return short();
      return make(`Le jour le plus chargé à venir est ${nameDay(top.date)}.`, all, { facts: week.map((f) => ({ label: up(nameDay(f.date)), value: `${num(f.covers)} clients, ${crew(f)}` })), missing: doubts(top) });
    }
    if (one.date < today) return why(one.date, 'sales'); const f = forecastFor(s, one.date)!;
    if (f.from === 'closed') return make(`D'habitude, vous n'ouvrez pas le ${DAYS[weekday(f.date)]}.`, all, { points: ['Je n\'ai aucune journée mesurée ce jour de la semaine.'] });
    return make(`${up(nameDay(f.date))} : prévoyez ${crew(f)}.`, all, { points: [`J'attends environ ${many(f.covers, 'client')}, entre ${num(f.low)} et ${num(f.high)}, avec un pic ${slot(f.peak)}.`, ...[['Le midi', f.noon] as const, ['Le soir', f.evening] as const].flatMap(([k, x]) => (x ? [`${k}, environ ${many(x.present, 'client')} en même temps au plus fort. Un serveur pour ${s.settings.perServer} clients : il en faut ${x.servers}.`] : [])), ...(f.booked ? [`${many(f.booked, 'client')} ${f.booked > 1 ? 'ont' : 'a'} déjà réservé.`] : [])], missing: doubts(f), source: f.from === 'same' ? `D'après ${f.samples > 1 ? `vos ${f.samples} derniers ${DAYS[weekday(f.date)]}s` : `un seul ${DAYS[weekday(f.date)]} mesuré`}.` : `D'après vos ${f.samples} dernières journées, tous jours confondus.` });
  }
  function doubts(f: Forecast): string[] {
    const e = accuracy(s.days); return [...(f.holiday ? [`C'est une date particulière (${f.holiday}) : mes moyennes n'en tiennent pas compte.`] : []), ...(f.from === 'all' ? ['Je n\'ai pas encore mesuré ce jour de la semaine : prévision très approximative.'] : f.samples < 4 ? ['Peu de journées mesurées : la marge d\'erreur est large.'] : []), ...(e ? [`Sur vos ${e.days} dernières journées, cette méthode se serait trompée de ${pct(e.error)} en moyenne.`] : []), 'La météo et les événements du quartier ne sont pas pris en compte.'];
  }
}
/** « 2 serveurs le midi et 4 le soir ». */
export function crew(f: Forecast): string {
  const n = (x: number) => many(x, 'serveur'), a = f.noon?.servers, b = f.evening?.servers;
  return a && b ? (a === b ? `${n(a)} midi et soir` : `${n(a)} le midi et ${b} le soir`) : a ? `${n(a)} le midi` : b ? `${n(b)} le soir` : 'au moins 1 serveur';
}
