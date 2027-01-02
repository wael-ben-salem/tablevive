import { useState } from 'react';
import { dispatch, lineCode, useRestaurant } from '../store/restaurant';
import { mmss, people, span } from '../ui/format';

/** Page du client qui attend à l'entrée : il s'inscrit seul et suit sa place en direct. */
export default function LinePage() {
  const v = useRestaurant((s) => s.line), mode = useRestaurant((s) => s.mode), link = useRestaurant((s) => s.link), [name, setName] = useState(''), [size, setSize] = useState(2), q = v?.party, code = lineCode();
  if (!v) return <div className="phone"><div className="scr"><h2>Connexion…</h2></div></div>;
  return <div className="phone"><div className="scr"><h2>{v.restaurant}</h2>
    {!q && <form className="card" onSubmit={(e) => { e.preventDefault(); dispatch({ type: 'queueAdd', name, size, code }); }}><h3>Rejoindre la file</h3><label>Prénom<input id="l-name" required maxLength={24} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} /></label><div className="row"><span style={{ flex: 1 }}>{people(size)}</span><button type="button" aria-label="Moins de personnes" disabled={size < 2} onClick={() => setSize(size - 1)}>−</button><button type="button" aria-label="Plus de personnes" disabled={size > 19} onClick={() => setSize(size + 1)}>+</button></div><button className="go tall">Prendre ma place</button></form>}
    {q?.status === 'waiting' && <div className="card y"><h3>{v.ahead ? `${v.ahead} ${v.ahead > 1 ? 'groupes' : 'groupe'} avant vous` : 'Vous êtes les prochains'}</h3><div>{v.seconds == null ? "Aucune table n'est assez grande. Parlez-en à l'accueil." : `Attente estimée : environ ${span(Math.max(60, v.seconds))}.`}</div><div className="sm">Gardez cette page ouverte : elle change dès que votre table est prête.</div></div>}
    {q?.status === 'notified' && <div className="card g"><h3>Votre table {q.table} vous attend</h3><div>Nous la gardons encore {mmss(v.until - v.now)}.</div>{q.coming ? <b>L'équipe sait que vous arrivez.</b> : <button className="go tall" onClick={() => dispatch({ type: 'coming', code })}>J'arrive</button>}</div>}
    {q?.status === 'absent' && <div className="card o"><h3>Votre table a été libérée</h3><div>Le délai est passé. Voyez avec l'accueil pour reprendre une place.</div></div>}
    {q && q.status !== 'absent' && <button className="ghost" onClick={() => dispatch({ type: 'queueLeave', code })}>Quitter la file</button>}
    <p className="soft sm" style={{ marginTop: 'auto' }}>{link === 'lost' ? 'Connexion perdue, nouvel essai en cours.' : mode === 'local' ? 'Essai sur cet appareil seulement.' : "Seul votre prénom est utilisé, jusqu'à ce que vous soyez à table."}</p></div></div>;
}
