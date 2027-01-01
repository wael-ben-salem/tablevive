import { useState } from 'react';
import { waits } from '../domain/estimate';
import type { Party } from '../domain/types';
import { dispatch, useRestaurant } from '../store/restaurant';
import { clock, mmss, people, span } from '../ui/format';
export default function QueuePage() {
  const s = useRestaurant((x) => x.state), w = waits(s), [name, setName] = useState(''), [size, setSize] = useState(2);
  const line = (q: Party) => { if (q.status === 'notified') return `Table ${q.table} gardée encore ${mmss(600 - (s.now - q.notifiedAt))}`; if (q.status === 'absent') return "Ne s'est pas présenté à temps"; const e = w.get(q.id); return `Attend depuis ${span(s.now - q.at)}. ${e ? `Table ${e.table} dans environ ${span(Math.max(60, e.seconds))}` : 'Aucune table assez grande'}.`; };
  return <div className="two"><div className="side"><h2>File d'attente</h2><form className="form" onSubmit={(e) => { e.preventDefault(); dispatch({ type: 'queueAdd', name, size }); setName(''); }}><label>Nom<input id="q-name" required maxLength={24} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></label><label>Personnes<input id="q-size" type="number" min={1} max={20} required value={size} onChange={(e) => setSize(Number(e.target.value))} /></label><button className="go">Ajouter</button></form>
    <div className="pan"><ul>{s.queue.map((q) => <li key={q.id}><div><b>{q.name}</b>, {people(q.size)}<div className="sm soft">{line(q)}</div></div><div className="acts">{q.status === 'notified' && <button className="go" onClick={() => dispatch({ type: 'queueSeat', party: q.id })}>Installer</button>}<button className="ghost" onClick={() => dispatch({ type: 'queueRemove', party: q.id })}>Retirer</button></div></li>)}{!s.queue.length && <li>Personne n'attend.</li>}</ul></div></div>
    <div className="side"><h2>Messages aux clients</h2><p className="soft">Le message est prêt dès qu'une table adaptée est propre. Elle est gardée 10 minutes. Aucun vrai SMS n'est envoyé pour l'instant.</p><div className="pan"><ul>{s.messages.map((m, i) => <li key={s.messages.length - i}><div><b>À {m.to}</b> <span className="soft sm">{clock(m.at)}</span><div>{m.text}</div></div></li>)}{!s.messages.length && <li>Aucun message pour l'instant.</li>}</ul></div></div></div>;
}
