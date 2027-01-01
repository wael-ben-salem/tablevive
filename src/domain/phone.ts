/** Numéro au format international. Les numéros français s'écrivent 06 ou 07. `null` si ce n'est pas un mobile plausible. */
export function toE164(raw: unknown): string | null {
  const s = String(raw ?? '').replace(/[\s.\-()]/g, '').replace(/^00/, '+');
  if (/^0[67]\d{8}$/.test(s)) return '+33' + s.slice(1);
  if (/^\+33/.test(s)) return /^\+33[67]\d{8}$/.test(s.replace('+330', '+33')) ? s.replace('+330', '+33') : null;
  return /^\+[1-9]\d{7,14}$/.test(s) ? s : null;
}
const GSM = new Set("@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà");
/** Garde un texte dans l'alphabet SMS de base : un « ê » ferait payer deux SMS au lieu d'un. */
export const toGsm = (t: string) => [...t.replace(/[’‘]/g, "'").replace(/[\u00a0\u202f]/g, ' ')].map((c) => (GSM.has(c) ? c : [...c.normalize('NFD')].filter((x) => GSM.has(x)).join(''))).join('');
