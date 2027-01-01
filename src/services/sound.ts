let ctx: AudioContext | null = null;
/** Le navigateur n'autorise le son qu'après un premier geste. */
addEventListener('pointerdown', () => { try { ctx ??= new AudioContext(); void ctx.resume(); } catch { /* pas de son */ } });
const KEY = 'suivi-tables/voix';
/** Annonces vocales, réglées appareil par appareil : utile avec une oreillette. */
export const voice = { ok: 'speechSynthesis' in window, get on() { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } }, set on(v: boolean) { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* pour cette visite seulement */ } if (!v && this.ok) speechSynthesis.cancel(); } };
export function say(text: string) { if (!voice.ok || !voice.on) return; const u = new SpeechSynthesisUtterance(text); u.lang = 'fr-FR'; u.rate = 1.05; speechSynthesis.speak(u); }
export function ring(alert: boolean) {
  try { navigator.vibrate?.(alert ? [200, 80, 200] : 120); if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = alert ? 740 : 560; g.gain.setValueAtTime(0.12, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5); o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.5); } catch { /* pas de son */ }
}
