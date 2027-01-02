import { useState } from 'react';
import { tasks } from '../domain/estimate';
import { CALL_LABEL, SERVERS } from '../domain/types';
import { say, voice } from '../services/sound';
import { dispatch, useRestaurant } from '../store/restaurant';
import { clock, countdown, mmss, people } from '../ui/format';
import { DONE } from './FloorPage';

const KEY = 'suivi-tables/serveur', mem = { get: () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } }, set: (v: string) => { try { localStorage.setItem(KEY, v); } catch { /* sans mémoire */ } } };
export default function ServerPage() {
  const s = useRestaurant((x) => x.state), [me, setMe] = useState(mem.get), [talk, setTalk] = useState(voice.on), all = tasks(s, CALL_LABEL), mine = me ? all.filter((x) => !x.table.claimedBy || x.table.claimedBy === me) : all, x = mine[0], time = (k: (typeof all)[0]) => (k.countdown ? countdown(s, k.table) : mmss(s.now - k.since));
  return <div className="two"><div className="side"><h2>Le téléphone du serveur</h2><p className="soft">L'urgent en premier. « Je m'en occupe » prévient les autres et arrête la relance du responsable. Seul « C'est fait » valide le passage : la caméra peut confondre un serveur et un client.</p>
    <label>Qui êtes-vous ?<select id="who" value={me} onChange={(e) => { setMe(e.target.value); mem.set(e.target.value); }}><option value="">Toute l'équipe</option>{SERVERS.map((n) => <option key={n}>{n}</option>)}</select></label>
    {voice.ok && <label className="sw"><input type="checkbox" checked={talk} onChange={(e) => { voice.on = e.target.checked; setTalk(e.target.checked); if (e.target.checked) say('Annonces activées'); }} /> Annoncer les alertes à voix haute sur cet appareil</label>}
    <div className="watch">{x ? <><b className="big">Table {x.table.id}</b><span>{x.text}</span><b style={{ color: `var(--${x.tone === 'orange' ? 'dirty' : 'busy'})` }}>{time(x)}</b><button className="go" onClick={() => dispatch({ type: x.done, table: x.table.id })}>Fait</button></> : <b className="big">Tout va bien</b>}</div><p className="soft sm" style={{ textAlign: 'center' }}>La même alerte sur une montre (aperçu).</p></div>
    <div className="phone"><div className="scr"><div className="row"><h2 style={{ flex: 1 }}>{me || "Toute l'équipe"}</h2><span className="num">{clock(s.now)}</span></div>
      {mine.map((k) => <div key={k.table.id + k.done} className={`card ${k.tone === 'red' ? 'r' : k.tone === 'orange' ? 'o' : ''}`}><div className="row"><h3 style={{ flex: 1 }}>Table {k.table.id}</h3><b className="num">{time(k)}</b></div><div>{k.text}{k.table.status === 'busy' && `, ${people(k.table.guests)}`}{k.table.claimedBy && <><br /><b>{k.table.claimedBy} s'en occupe</b></>}</div><div className="acts">{me && !k.table.claimedBy && k.done !== 'checked' && <button className="go" onClick={() => dispatch({ type: 'claim', table: k.table.id, by: me })}>Je m'en occupe</button>}<button className={me && k.table.claimedBy === me ? 'go' : ''} onClick={() => dispatch({ type: k.done, table: k.table.id })}>{DONE[k.done]}</button></div></div>)}
      {!mine.length && <div className="card g"><h3>Tout est à jour</h3><div>Vous serez prévenu dès qu'une table a besoin de vous.</div></div>}{!me && <p className="soft sm">Choisissez un nom pour prendre une table en charge.</p>}</div></div></div>;
}
