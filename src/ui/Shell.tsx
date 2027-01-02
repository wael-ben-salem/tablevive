import { useState } from 'react';
import { dispatch, joinServer, stayLocal, toggleShare, useRestaurant } from '../store/restaurant';
import { clock } from './format';

const SHARE = { local: 'Relier un téléphone', host: 'Arrêter le direct', follower: 'Quitter le direct', server: '' };
/** `trial` : la page a son propre service, l'horloge et la vitesse d'ici prêteraient à confusion. */
export function Header({ trial }: { trial?: boolean }) {
  const { state: s, canUndo, mode, link, canShare } = useRestaurant();
  return <header><div className="w">
    <div className="t"><h1>{s.layout.name}</h1><p className="soft sm">{link === 'lost' ? <span className="warn">Connexion perdue, nouvel essai en cours…</span> : trial ? 'Essai sur une vraie vidéo, séparé de votre service.' : s.demo ? 'Démonstration : clients et chiffres simulés.' : 'Service en cours.'}</p></div>
    {!trial && <span id="clock" aria-label="Heure du service">{clock(s.now)}</span>}
    {!trial && s.demo && <div className="seg" role="group" aria-label="Vitesse du service">{[0, 1, 20, 60].map((v) => <button key={v} aria-pressed={s.speed === v} onClick={() => dispatch({ type: 'speed', value: v })}>{v ? '×' + v : 'Pause'}</button>)}</div>}
    {!trial && <button className="ghost" disabled={mode !== 'follower' && !canUndo} onClick={() => dispatch({ type: 'undo' })}>Annuler</button>}
    {canShare && mode !== 'server' && <button onClick={toggleShare}>{SHARE[mode]}</button>}
  </div></header>;
}
export function Toasts() { const list = useRestaurant((s) => s.toasts); return <div id="toast" aria-live="assertive">{list.map((t) => <div key={t.id} className={t.level === 'alert' ? 'r' : ''}>{t.text}</div>)}</div>; }
export function PinGate() {
  const ask = useRestaurant((s) => s.askPin), [pin, set] = useState(''); if (!ask) return null;
  return <div className="pin"><form className="pan" onSubmit={(e) => { e.preventDefault(); void joinServer(pin.trim()); }}><h2>Code de l'équipe</h2><p className="soft sm">Il s'affiche au démarrage du serveur.</p><label>Code<input id="staff-pin" inputMode="numeric" autoComplete="off" autoFocus value={pin} onChange={(e) => set(e.target.value)} /></label>{ask === 'wrong' && <p className="warn">Ce code n'est pas le bon. Après 8 essais, attendez une minute.</p>}<div className="acts"><button className="go">Entrer</button><button type="button" className="ghost" onClick={stayLocal}>Essayer sans le serveur</button></div></form></div>;
}
