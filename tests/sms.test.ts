import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it, vi } from 'vitest';

let phone: Server | undefined;
afterEach(() => { phone?.close(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
/** Faux téléphone : mêmes adresses et mêmes réponses que « SMS Gateway for Android ». */
async function setup(states: string[], password = 'mdp') {
  const got: Record<string, unknown>[] = [], log = vi.spyOn(console, 'error').mockImplementation(() => {});
  phone = createServer((q, r) => {
    const send = (code: number, v: object) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(v)); };
    if (q.headers.authorization !== 'Basic ' + Buffer.from('sms:mdp').toString('base64')) return send(401, {});
    if (q.method === 'GET' && q.url === '/message/a1') return send(200, { id: 'a1', state: states.length > 1 ? states.shift() : states[0], recipients: [{ phoneNumber: '+33612345678', error: 'aucun réseau' }] });
    let s = ''; q.on('data', (d) => (s += d)).on('end', () => { got.push({ url: q.url, ...JSON.parse(s) }); send(202, { id: 'a1', state: 'Pending' }); });
  });
  await new Promise<void>((ok) => phone!.listen(0, '127.0.0.1', ok));
  for (const [k, v] of Object.entries({ SMS_TEST: '', BREVO_API_KEY: 'cle', SMS_PHONE_URL: `127.0.0.1:${(phone.address() as AddressInfo).port}/message`, SMS_PHONE_USER: 'sms', SMS_PHONE_PASSWORD: password, SMS_PHONE_WAIT: '2500' })) vi.stubEnv(k, v);
  vi.resetModules(); return { ...(await import('../server/sms')), got, log };
}
it('envoie par le téléphone, avant Brevo, et attend la confirmation', async () => {
  const { sendSms, smsMode, got } = await setup(['Pending', 'Sent']);
  expect(smsMode).toBe('on'); expect(await sendSms('+33612345678', 'Votre table est prête')).toBe(true);
  expect(got).toEqual([{ url: '/message', textMessage: { text: 'Votre table est prete' }, phoneNumbers: ['+33612345678'], ttl: 60, withDeliveryReport: false }]);
});
it("signale un échec, une absence de confirmation et un mauvais mot de passe", async () => {
  let t = await setup(['Failed']); expect(await t.sendSms('+33612345678', 'x')).toBe(false); expect(t.log.mock.calls[0][0]).toContain('aucun réseau'); phone!.close();
  t = await setup(['Pending']); expect(await t.sendSms('+33612345678', 'x')).toBe(false); expect(t.log.mock.calls.at(-1)![0]).toContain("pas confirmé"); phone!.close();
  t = await setup(['Sent'], 'faux'); expect(await t.sendSms('+33612345678', 'x')).toBe(false); expect(t.log.mock.calls.at(-1)![0]).toContain('mot de passe');
});
