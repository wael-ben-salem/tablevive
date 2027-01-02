/* npm run sms:test -- 0612345678 : envoie un vrai SMS pour vérifier le réglage. */
import { toE164 } from '../src/domain/phone';
import { sendSms, smsLabel, smsMode } from './sms';
const to = toE164(process.argv[2]);
console.log('SMS : ' + smsLabel);
if (!to) { console.error('Indiquez un numéro de mobile, par exemple : npm run sms:test -- 0612345678 (hors de France : +216…)'); process.exitCode = 1; }
else if (smsMode === 'off') process.exitCode = 1;
else if (await sendSms(to, 'TableVive : les SMS fonctionnent.')) console.log(smsMode === 'test' ? "Rien n'est parti : SMS_TEST vaut 1." : 'SMS envoyé.');
else process.exitCode = 1;
