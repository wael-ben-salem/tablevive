/* Envoi des SMS par Brevo. Les numéros restent en mémoire, jamais dans l'état du service ni dans un fichier. */
import { toGsm } from '../src/domain/phone';

const env = process.env, KEY = env.BREVO_API_KEY, MAX = Number(env.SMS_MAX_PER_DAY ?? 200);
export type SmsMode = 'off' | 'test' | 'on';
export const smsMode: SmsMode = env.SMS_TEST === '1' ? 'test' : KEY ? 'on' : 'off';
const SENDER = (env.SMS_SENDER ?? 'TableVive').replace(/[^A-Za-z0-9]/g, '').slice(0, 11) || 'TableVive';
let day = '', count = 0;
/** Une seule tentative : en cas de doute, un client prévenu de vive voix vaut mieux que deux SMS. */
export async function sendSms(to: string, text: string): Promise<boolean> {
  const today = new Date().toDateString(); if (today !== day) { day = today; count = 0; }
  if (smsMode === 'off') return false;
  if (count >= MAX) { console.error(`SMS non envoyé : plafond de ${MAX} par jour atteint.`); return false; }
  count++; const content = toGsm(text).slice(0, 160);
  if (smsMode === 'test') { console.log(`[SMS d'essai] ··${to.slice(-2)} : ${content}`); return true; }
  try {
    const r = await fetch(env.BREVO_URL ?? 'https://api.brevo.com/v3/transactionalSMS/send', { method: 'POST', signal: AbortSignal.timeout(10000), headers: { 'api-key': KEY!, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ sender: SENDER, recipient: to, content, type: 'transactional' }) });
    if (!r.ok) console.error(`SMS refusé par Brevo (${r.status}) : ${((await r.json().catch(() => ({}))) as { message?: string }).message ?? 'sans détail'}`);
    return r.ok;
  } catch (e) { console.error('SMS non envoyé :', (e as Error).message); return false; }
}
