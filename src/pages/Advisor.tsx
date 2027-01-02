import { useMemo, useState } from 'react';
import { answer, crew, EXAMPLES, nameDay, type Answer } from '../domain/assistant';
import { accuracy, ENOUGH, nextDays, usable } from '../domain/forecast';
import { serviceDate } from '../domain/journal';
import { askServer, dispatch, live, useRestaurant, type AiReply } from '../store/restaurant';
import { NumberField } from './OwnerPage';
import './advisor.css';

const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
/** Assistant et prévision du patron. Tout est calculé ici, à partir de l'historique. */
export default function Advisor() { return <div className="two adv"><Ask /><Plan /></div>; }

function Ask() {
  const ai = useRestaurant((x) => x.ai), [q, setQ] = useState(''), [asked, setAsked] = useState(''), [a, setA] = useState<Answer | null>(null), [smart, setSmart] = useState<AiReply | 'wait' | null>(null);
  const ask = (text: string) => { if (!text.trim()) return; setQ(text); setAsked(text); setSmart(null); setA(answer(live(), text)); };
  const more = async () => { const text = asked; setSmart('wait'); const r = await askServer(text); setAsked((now) => { if (now === text) setSmart(r); return now; }); };
  return <section className="side" aria-label="Assistant"><h2>Demandez à vos chiffres</h2>
    <form className="ask" onSubmit={(e) => { e.preventDefault(); ask(q); }}><input id="ask" aria-label="Votre question" maxLength={300} autoComplete="off" placeholder="Pourquoi samedi était lent ?" value={q} onChange={(e) => setQ(e.target.value)} /><button className="go">Demander</button></form>
    <div className="chips">{EXAMPLES.map((x) => <button key={x} type="button" className="ghost sm" onClick={() => ask(x)}>{x}</button>)}</div>
    {a && <div className="pan" aria-live="polite"><p className="soft sm">{asked}</p><p className="said">{a.title}</p>
      {a.points.length > 0 && <ul className="pts">{a.points.map((p) => <li key={p}>{p}</li>)}</ul>}
      {a.facts.length > 0 && <table className="facts">{a.facts.some((f) => f.usual) && <thead><tr><td /><th scope="col">{a.source.startsWith('La seconde') ? '1re' : 'Ce jour'}</th><th scope="col">{a.source.startsWith('La seconde') ? '2de' : "D'habitude"}</th></tr></thead>}<tbody>{a.facts.map((f) => <tr key={f.label}><th scope="row">{f.label}</th><td>{f.value}</td>{f.usual && <td className="soft">{f.usual}</td>}</tr>)}</tbody></table>}
      {a.advice && <p><b>Conseil.</b> {a.advice}</p>}
      {(a.missing.length > 0 || a.source || a.sim) && <div className="soft sm">{a.sim && <p className="warn">Chiffres simulés, pour la démonstration.</p>}{a.source && <p>{a.source}</p>}{a.missing.map((m) => <p key={m}>{m}</p>)}</div>}
      {ai && <><button type="button" className="ghost" disabled={smart === 'wait'} onClick={() => void more()}>{smart === 'wait' ? "L'IA réfléchit…" : "Demander aussi à l'IA externe (payant)"}</button>{smart && smart !== 'wait' && ('text' in smart ? <div><p className="soft sm">Réponse écrite par une IA externe. Vérifiez les chiffres importants.</p><p className="ia">{smart.text}</p></div> : <p className="warn">{smart.error}</p>)}</>}</div>}
  </section>;
}

function Plan() {
  const s = useRestaurant((x) => x.state), today = serviceDate(s), per = s.settings.perServer;
  /* `bookings` change d'identité chaque seconde avec le serveur : on compare son contenu. */
  const books = s.bookings.map((b) => b.id).join(), plan = useMemo(() => nextDays(s), [s.days, today, per, books]), err = useMemo(() => accuracy(s.days), [s.days]), n = usable(s).length, sim = s.days.some((d) => d.sim);
  const top = Math.max(1, ...plan.map((f) => f?.high ?? 0)), recent = [...(s.today.groups ? [s.today] : []), ...s.days.slice(-7).reverse()];
  return <section className="side" aria-label="Prévision"><h2>Clients attendus et serveurs à prévoir</h2>
    {n < ENOUGH ? <p>La prévision commence après {ENOUGH} journées de service mesurées. Vous en avez {n}.</p> : <>
      <ul className="fore">{plan.map((f) => f && <li key={f.date}><b>{f.date === today ? "Aujourd'hui" : cap(nameDay(f.date))}</b>{f.from === 'closed' ? <span className="soft">Fermé d'habitude</span> : <>
        <div className="track" role="img" aria-label={`Entre ${f.low} et ${f.high} clients`} title={`Entre ${f.low} et ${f.high} clients`}><i style={{ width: `${(f.covers / top) * 100}%` }} /><em style={{ left: `${(f.low / top) * 100}%`, width: `${((f.high - f.low) / top) * 100}%` }} /></div>
        <span className="num">{f.covers} clients <span className="soft sm">({f.low} à {f.high})</span></span><span>{cap(crew(f))}</span>{(f.holiday || f.from === 'all' || f.booked > 0) && <span className="soft sm">{[f.holiday && `${cap(f.holiday)} : prévision moins sûre`, f.from === 'all' && 'Jour jamais mesuré : très approximatif', f.booked > 0 && `${f.booked} déjà réservés`].filter(Boolean).join('. ')}</span>}</>}</li>)}</ul>
      <p className="soft sm">{sim && <span className="warn">Historique simulé, pour la démonstration. </span>}Moyenne des mêmes jours sur 8 semaines, les plus récents comptant davantage. Le trait clair montre la marge.{err && ` Sur les ${err.days} dernières journées, l'erreur moyenne aurait été de ${Math.round(err.error * 100)}\u00a0%.`} La météo et les événements ne sont pas pris en compte.</p></>}
    <label htmlFor="per" className="per">Clients présents par serveur<NumberField id="per" label="Clients présents par serveur" value={per} min={4} max={80} save={(value) => dispatch({ type: 'setting', key: 'perServer', value })} /></label>
    <p className="soft sm">À régler selon votre service : environ 5 en gastronomique, 20 en bistrot, 25 à 30 en brasserie.</p>
    {recent.length > 0 && <details><summary>Compléter mes journées</summary><p className="soft sm">Notez combien de serveurs étaient en salle au plus fort. L'assistant peut alors expliquer un retard par la taille de l'équipe. Écartez un jour inhabituel, comme une soirée privée.</p>
      <ul className="past">{recent.map((d) => <li key={d.date}><span><b>{d.date === today ? "Aujourd'hui" : cap(nameDay(d.date))}</b> <span className="soft sm">{d.covers} clients</span></span><NumberField id={`n-${d.date}`} label={`Serveurs en salle, ${nameDay(d.date)}`} value={d.servers ?? 0} max={99} save={(v) => dispatch({ type: 'day', date: d.date, servers: v || null })} /><label className="sw"><input type="checkbox" checked={d.skip} onChange={(e) => dispatch({ type: 'day', date: d.date, skip: e.target.checked })} /> Écarter</label></li>)}</ul></details>}
  </section>;
}
