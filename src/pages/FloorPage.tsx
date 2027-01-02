import { lazy, useCallback, useState } from 'react';
import { firstToFree, secondsLeft, tasks } from '../domain/estimate';
import { CALL_LABEL, PHASES } from '../domain/types';
import { dispatch, useRestaurant } from '../store/restaurant';
import type { Crowd } from '../scene/crowd';
import type { View } from '../scene/LiveScene';
import { clock, countdown, mmss, span } from '../ui/format';
import Plan2D from '../ui/Plan2D';
import Stage from '../ui/Stage';
import TableSheet from '../ui/TableSheet';

const LiveScene = lazy(() => import('../scene/LiveScene'));
export const DONE = { visit: "C'est fait", clean: 'Table propre', checked: 'Vérifié', found: 'Mis de côté', serve: 'Servi' };
const VIEWS: Record<View | 'plan', [string, string]> = {
  libre: ['Vue 3D', 'Glissez pour tourner, pincez ou utilisez la molette pour zoomer. Touchez une table pour agir.'],
  camera: ['Caméra', "Ce que verrait votre caméra. L'état affiché vient du service, il n'est pas lu dans l'image."],
  entree: ["Depuis l'entrée", 'Ce que voit un client en arrivant.'],
  serveur: ['Suivre un serveur', 'La vue suit le serveur qui a une table à voir.'],
  plan: ['Plan', 'Le plan vu de dessus. Touchez une table pour agir.'],
};
declare global { interface Window { __crowd?: Crowd } }
export default function FloorPage() {
  const s = useRestaurant((x) => x.state), [view, setView] = useState<View | 'plan'>('libre'), [pick, setPick] = useState<number | null>(null), [blur, setBlur] = useState(true);
  const onCrowd = useCallback((c: Crowd) => { window.__crowd = c; }, []), close = useCallback(() => setPick(null), []), first = firstToFree(s), todo = tasks(s, CALL_LABEL), n = (k: string) => s.tables.filter((t) => t.status === k).length;
  const plan = <Plan2D l={s.layout} s={s} onPick={setPick} />;
  if (!s.layout.tables.length) return <div className="pan"><h2>Votre restaurant n'a pas encore de table</h2><p>Dessinez-le, puis ouvrez le service.</p><div className="acts"><a href="#mon-restaurant"><button className="go">Dessiner mon restaurant</button></a></div></div>;
  return <>
    <div className="bar"><div className="seg" role="group" aria-label="Point de vue">{(Object.keys(VIEWS) as (View | 'plan')[]).map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{VIEWS[v][0]}</button>)}</div>
      {view === 'camera' && <label className="sw"><input type="checkbox" checked={blur} onChange={(e) => setBlur(e.target.checked)} /> Flouter les visages</label>}
      <div className="counts" style={{ margin: 0 }}>{(['free', 'busy', 'dirty'] as const).map((k, i) => <span key={k}><i style={{ background: `var(--${k})` }} />{['Libres', 'Occupées', 'À débarrasser'][i]} : {n(k)}</span>)}</div></div>
    <div className="salle"><div>{view === 'plan' ? <div className="stage">{plan}</div> : <Stage fallback={plan}><LiveScene layout={s.layout} view={view} blur={blur} onPick={setPick} onCrowd={onCrowd} /></Stage>}<p className="soft sm" style={{ marginTop: 10 }}>{VIEWS[view][1]}</p></div>
      <div className="side">
        {view === 'camera' ? <div className="pan"><h2>Ce qui est transmis</h2><ul className="log">{s.log.map((x, i) => <li key={s.log.length - i}><div><span className="num soft">{clock(x.at)}</span> {x.text}</div></li>)}</ul></div> : <>
          {first && <div className="pan first"><h3>Se libère en premier</h3><div className="big">Table {first.id}, environ {span(secondsLeft(s, first)).replaceAll(' ', '\u00a0')}</div><p className="sm soft">{PHASES[first.phase]}, à table depuis {span(s.now - first.since)}. Estimation selon l'avancement du repas et la durée moyenne.</p></div>}
          <div className="pan"><h2>À traiter maintenant</h2><ul>{todo.slice(0, 6).map((x) => <li key={x.table.id + x.done}><div><b><span className="dot" style={{ background: `var(--${x.tone === 'orange' ? 'dirty' : 'busy'})` }} />Table {x.table.id}</b><div className="sm soft">{x.text} · {x.countdown ? countdown(s, x.table) : mmss(s.now - x.since)}{x.table.claimedBy && ` · ${x.table.claimedBy} s'en occupe`}</div></div><button onClick={() => dispatch({ type: x.done, table: x.table.id })}>{DONE[x.done]}</button></li>)}{!todo.length && <li>Rien à traiter pour le moment.</li>}</ul></div></>}
        {s.demo && <div className="pan"><label className="sw"><input type="checkbox" checked={s.auto} onChange={(e) => dispatch({ type: 'auto', value: e.target.checked })} /> Faire vivre la salle toute seule</label><label>Affluence<select value={s.settings.rush} onChange={(e) => dispatch({ type: 'setting', key: 'rush', value: e.target.value })}><option value="calme">Calme</option><option value="normal">Normale</option><option value="rush">Coup de feu</option></select></label></div>}
      </div></div>
    {pick != null && <TableSheet id={pick} close={close} />}
  </>;
}
