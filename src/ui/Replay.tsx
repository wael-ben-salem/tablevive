import { useEffect, useState } from 'react';
import type { State } from '../domain/types';
import { clock } from './format';
import Plan2D from './Plan2D';

const LOOK: Record<string, [string, string]> = { f: ['var(--free)', 'libre'], a: ['#ffb3b7', 'attend'], r: ['#ff2f3d', 'en retard'], s: ['var(--busy)', 'servie'], d: ['var(--dirty)', 'débarrasser'] };
/** Revoit le service en accéléré, sur le plan. */
export default function Replay({ s }: { s: State }) {
  const h = s.history, [i, set] = useState<number | null>(null), [play, setPlay] = useState(false), last = h.length - 1, at = Math.min(i ?? last, last);
  useEffect(() => { if (!play) return; const t = setInterval(() => set((x) => { const n = (x ?? 0) + 1; if (n >= last) { setPlay(false); return last; } return n; }), 140); return () => clearInterval(t); }, [play, last]);
  if (h.length < 5) return <p className="soft">Le film apparaît après dix minutes de service. Passez en ×60 pour l'obtenir vite.</p>;
  const f = h[at], late = [...f.cells].filter((c) => c === 'r').length, full = [...f.cells].filter((c) => c !== 'f').length;
  return <div className="side"><div className="stage" style={{ height: 'clamp(300px,50vh,520px)' }}><Plan2D l={s.layout} s={s} paint={(id) => LOOK[f.cells[s.tables.findIndex((t) => t.id === id)]]} /></div>
    <div className="row"><button className="go" onClick={() => { if (!play && at >= last) set(0); setPlay(!play); }}>{play ? 'Pause' : 'Revoir le service'}</button><b className="num">{clock(f.at)}</b><input id="replay" type="range" aria-label="Moment du service" style={{ flex: '1 1 200px' }} min={0} max={last} value={at} onChange={(e) => { setPlay(false); set(Number(e.target.value)); }} /><span className="soft sm">{full} {full > 1 ? 'tables prises' : 'table prise'}{late > 0 && `, ${late} en retard`}</span></div></div>;
}
