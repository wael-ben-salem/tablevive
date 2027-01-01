let ctx: AudioContext | null = null;
/** Le navigateur n'autorise le son qu'après un premier geste. */
addEventListener('pointerdown', () => { try { ctx ??= new AudioContext(); void ctx.resume(); } catch { /* pas de son */ } });
export function ring(alert: boolean) {
  try { navigator.vibrate?.(alert ? [200, 80, 200] : 120); if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = alert ? 740 : 560; g.gain.setValueAtTime(0.12, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5); o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.5); } catch { /* pas de son */ }
}
