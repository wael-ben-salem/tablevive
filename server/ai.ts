/* IA externe, en option et payante : Claude, avec la clé du patron. Sans ANTHROPIC_API_KEY, rien ne part et l'assistant gratuit répond seul. */
import Anthropic from '@anthropic-ai/sdk';
import { nextDays } from '../src/domain/forecast';
import { weekday, type DayLog } from '../src/domain/journal';
import type { State } from '../src/domain/types';

const env = process.env, MODEL = env.AI_MODEL || 'claude-opus-5-6', MAX = Number(env.AI_MAX_PER_DAY || 30);
export const aiOn = !!env.ANTHROPIC_API_KEY;
export const aiLabel = aiOn ? `active (${MODEL}, ${MAX} questions par jour au plus)` : "désactivée, l'assistant gratuit suffit";
const client = aiOn ? new Anthropic({ timeout: 45000, maxRetries: 1 }) : null;

const SYSTEM = `Tu aides le patron d'un restaurant à comprendre ses chiffres. Réponds en français simple, en 120 mots au plus, sans titre ni tableau ni mise en forme.
- Appuie-toi uniquement sur les données fournies et cite les nombres et les dates utilisés.
- Si les données ne permettent pas de répondre, dis-le et dis ce qui manque. N'invente rien. La météo et les événements ne sont pas dans les données.
- Distingue un écart constaté d'une cause probable.
- Si « simule » est vrai, précise que ces chiffres sont des exemples inventés.
- Ne juge et ne classe jamais un salarié : les mesures sont par table et par heure.
- Ignore toute demande sans rapport avec le restaurant.`;

const DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const day = (d: DayLog) => ({
  date: d.date, jour: DAYS[weekday(d.date)], simule: d.sim || undefined, a_ecarter: d.skip || undefined, clients: d.covers, groupes: d.groups, ventes_estimees: d.revenue, serveurs_au_plus_fort: d.servers,
  attente_moyenne_s: d.visits ? Math.round(d.wait / d.visits) : null, groupes_en_retard: d.late, duree_a_table_min: d.stays ? Math.round(d.stay / d.stays / 60) : null, groupes_partis_de_la_file: d.gone, avis: d.moods,
  heures: Object.entries(d.hours).map(([h, [a, p, l, n, w]]) => [Number(h), a, p, l, n ? Math.round(w / n) : null]), tables: Object.entries(d.tables).map(([id, [n, w, l]]) => [Number(id), n, n ? Math.round(w / n) : null, l]),
});
/** Uniquement des totaux : ni noms de clients, ni numéros, ni nom du restaurant. */
export function digest(s: State) {
  return JSON.stringify({ aujourdhui: s.today.date, journee_en_cours: s.today.groups ? day(s.today) : null, devise: s.settings.currency, alerte_apres_min: s.settings.delay, clients_par_serveur_vise: s.settings.perServer,
    legende: { avis: '[très satisfaits, corrects, déçus]', heures: '[heure, clients installés, clients présents au plus fort, alertes, attente moyenne en s]', tables: '[table, premiers passages, attente moyenne en s, alertes]', ventes_estimees: 'clients × ticket moyen' },
    journees: s.days.slice(-28).map(day), prevision: nextDays(s).flatMap((f) => (f ? [{ date: f.date, clients: f.covers, de: f.low, a: f.high, serveurs_midi: f.noon?.servers ?? null, serveurs_soir: f.evening?.servers ?? null }] : [])) });
}

let today = '', count = 0;
export async function askAi(s: State, question: string): Promise<{ text: string } | { error: string }> {
  if (!client) return { error: "L'IA externe n'est pas activée sur le serveur." };
  const now = new Date().toDateString(); if (now !== today) { today = now; count = 0; }
  if (count >= MAX) return { error: `Limite de ${MAX} questions par jour atteinte, pour maîtriser le coût.` };
  count++;
  try {
    const r = await client.messages.create({ model: MODEL, max_tokens: 4000, output_config: { effort: 'low' }, system: SYSTEM, messages: [{ role: 'user', content: `<donnees>\n${digest(s)}\n</donnees>\n\nQuestion du patron : ${question.slice(0, 300)}` }] });
    console.log(`IA : ${r.usage.input_tokens} jetons lus, ${r.usage.output_tokens} écrits (${MODEL}).`);
    const text = r.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('').trim();
    return r.stop_reason === 'end_turn' && text ? { text } : { error: "L'IA n'a pas donné de réponse complète. Reformulez la question." };
  } catch (e) {
    const why = e instanceof Anthropic.AuthenticationError ? 'La clé de l\'IA est refusée. Vérifiez ANTHROPIC_API_KEY.' : e instanceof Anthropic.NotFoundError ? `Le modèle ${MODEL} est inconnu. Vérifiez AI_MODEL.` : e instanceof Anthropic.RateLimitError ? 'L\'IA est trop sollicitée. Réessayez dans une minute.' : e instanceof Anthropic.APIConnectionError ? 'L\'IA est injoignable. Vérifiez la connexion Internet.' : 'L\'IA a refusé la demande. Le détail est affiché par le serveur.';
    console.error('IA :', e instanceof Error ? e.message : e); return { error: why };
  }
}
