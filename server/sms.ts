/* Envoi des SMS, par un téléphone Android (gratuit avec un forfait qui inclut les SMS) ou par Brevo (payant).
   Les numéros restent en mémoire, jamais dans l'état du service ni dans un fichier. */
import { toGsm } from '../src/domain/phone';

const env = process.env, MAX = Number(env.SMS_MAX_PER_DAY || 200);
export type SmsMode = 'off' | 'test' | 'on';
/** Renvoie la raison de l'échec, ou `null` si le SMS est parti. */
type Send = (to: string, content: string) => Promise<string | null>;
const reason = async (r: Response) => ((await r.json().catch(() => ({}))) as { message?: string }).message ?? 'sans détail';

/* Application « SMS Gateway for Android » (capcom6), serveur local : le téléphone est sur le même Wi-Fi. */
const PHONE = (env.SMS_PHONE_URL ?? '').trim().replace(/\/+$/, '').replace(/\/messages?$/, ''), WAIT = Number(env.SMS_PHONE_WAIT || 20000);
const viaPhone: Send = async (to, text) => {
  const base = /^https?:\/\//.test(PHONE) ? PHONE : 'http://' + PHONE, headers = { authorization: 'Basic ' + Buffer.from(`${env.SMS_PHONE_USER ?? ''}:${env.SMS_PHONE_PASSWORD ?? ''}`).toString('base64'), 'content-type': 'application/json' };
  /* Passé une minute, le téléphone n'envoie plus : l'équipe aura déjà prévenu le client de vive voix. */
  const r = await fetch(base + '/message', { method: 'POST', signal: AbortSignal.timeout(8000), headers, body: JSON.stringify({ textMessage: { text }, phoneNumbers: [to], ttl: 60, withDeliveryReport: false }) });
  if (r.status === 401) return "le téléphone refuse l'identifiant ou le mot de passe";
  if (!r.ok) return `le téléphone refuse le message (${r.status}) : ${await reason(r)}`;
  const { id } = (await r.json()) as { id: string };
  for (const end = Date.now() + WAIT; Date.now() < end; ) {
    await new Promise((ok) => setTimeout(ok, 1000));
    const q = await fetch(`${base}/message/${encodeURIComponent(id)}`, { headers, signal: AbortSignal.timeout(8000) }).catch(() => null); if (!q?.ok) continue;
    const m = (await q.json()) as { state: string; recipients?: { error?: string | null }[] };
    if (m.state === 'Sent' || m.state === 'Delivered') return null;
    if (m.state === 'Failed' || m.state === 'Cancelled') return `le téléphone n'a pas pu l'envoyer : ${m.recipients?.[0]?.error ?? 'sans détail'}`;
  }
  return "le téléphone n'a pas confirmé l'envoi";
};

const KEY = env.BREVO_API_KEY, SENDER = (env.SMS_SENDER ?? 'TableVive').replace(/[^A-Za-z0-9]/g, '').slice(0, 11) || 'TableVive';
const viaBrevo: Send = async (recipient, content) => {
  const r = await fetch(env.BREVO_URL ?? 'https://api.brevo.com/v3/transactionalSMS/send', { method: 'POST', signal: AbortSignal.timeout(10000), headers: { 'api-key': KEY!, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ sender: SENDER, recipient, content, type: 'transactional' }) });
  return r.ok ? null : `refusé par Brevo (${r.status}) : ${await reason(r)}`;
};

const way = PHONE ? viaPhone : KEY ? viaBrevo : null;
export const smsMode: SmsMode = env.SMS_TEST === '1' ? 'test' : way ? 'on' : 'off';
export const smsLabel = smsMode === 'off' ? 'désactivés (voir « Envoyer de vrais SMS » dans README.md)' : smsMode === 'test' ? 'essai, rien ne part' : PHONE ? 'actifs, par le téléphone Android' : 'actifs, par Brevo';
let day = '', count = 0;
/** Une seule tentative : en cas de doute, un client prévenu de vive voix vaut mieux que deux SMS. */
export async function sendSms(to: string, text: string): Promise<boolean> {
  const today = new Date().toDateString(); if (today !== day) { day = today; count = 0; }
  if (smsMode === 'off') return false;
  if (count >= MAX) { console.error(`SMS non envoyé : plafond de ${MAX} par jour atteint.`); return false; }
  count++; const content = toGsm(text).slice(0, 160);
  if (smsMode === 'test') { console.log(`[SMS d'essai] ··${to.slice(-2)} : ${content}`); return true; }
  const why = await way!(to, content).catch((e: Error) => (PHONE ? `téléphone injoignable à l'adresse ${PHONE}` : `Brevo injoignable (${e.message})`));
  if (why) console.error('SMS non envoyé : ' + why); return !why;
}
