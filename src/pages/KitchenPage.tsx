import { useState } from 'react';
import { isLive, lineText } from '../domain/orders';
import type { Order, OrderLine } from '../domain/types';
import { dispatch, useRestaurant } from '../store/restaurant';
import { clock, mmss } from '../ui/format';

const SHOW = { tout: 'Tout', cuisine: 'Cuisine', bar: 'Bar' } as const, LABEL = { [-1]: 'Indisponible', 0: 'À faire', 1: 'En cours', 2: 'Prêt', 3: 'Servi' } as const;
const KEY = 'suivi-tables/poste', saved = () => { try { const v = localStorage.getItem(KEY); return v === 'cuisine' || v === 'bar' ? v : 'tout'; } catch { return 'tout'; } };
/** L'écran de la cuisine ou du bar : les commandes, de la plus ancienne à la plus récente. */
export default function KitchenPage() {
  const s = useRestaurant((x) => x.state), [show, setShow] = useState<keyof typeof SHOW>(saved), [miss, setMiss] = useState<string | null>(null);
  const rows = (o: Order) => o.lines.map((l, i) => ({ l, i })).filter(({ l }) => show === 'tout' || l.bar === (show === 'bar')), open = (l: OrderLine) => l.step === 0 || l.step === 1;
  const list = s.orders.map((o) => ({ o, lines: rows(o) })).filter(({ lines }) => lines.some(({ l }) => open(l))), done = s.orders.filter((o) => isLive(s, o)).map((o) => ({ o, lines: rows(o).filter(({ l }) => l.step === 2) })).filter(({ lines }) => lines.length);
  const step = (o: Order, lines: number[], n: -1 | 0 | 1 | 2) => dispatch({ type: 'orderStep', order: o.id, lines, step: n });
  const todo = new Map<string, number>(); for (const { lines } of list) for (const { l } of lines) if (open(l)) todo.set(l.name, (todo.get(l.name) ?? 0) + l.qty);
  return <><div className="bar"><h2 style={{ flex: 1 }}>{list.length ? `${list.length} commande${list.length > 1 ? 's' : ''} à préparer` : 'Aucune commande à préparer'}</h2><div className="seg" role="group" aria-label="Poste">{(Object.keys(SHOW) as (keyof typeof SHOW)[]).map((k) => <button key={k} aria-pressed={show === k} onClick={() => { setShow(k); try { localStorage.setItem(KEY, k); } catch { /* pour cette visite */ } }}>{SHOW[k]}</button>)}</div></div>
    {!s.menu.open && <p className="warn" style={{ marginBottom: 12 }}>La commande par QR code est fermée. Ouvrez-la dans <a href="#carte">Carte</a>.</p>}
    {todo.size > 0 && <p className="soft" style={{ marginBottom: 14 }}>En tout : {[...todo].map(([n, q]) => `${q} × ${n}`).join(', ')}</p>}
    <div className="tickets">{list.map(({ o, lines }) => { const age = s.now - o.at, live = isLive(s, o), rest = lines.filter(({ l }) => open(l)).map((x) => x.i), fresh = lines.filter(({ l }) => l.step === 0).map((x) => x.i);
      return <article key={o.id} className={`card ${age > 1200 ? 'r' : age > 600 ? 'y' : ''}`}><div className="row"><b className="big" style={{ flex: 1 }}>Table {o.table}</b><b className="num">{mmss(age)}</b></div><div className="sm">Commande {o.id}, reçue à {clock(o.at)}</div>
        {!live && <b>Les clients sont partis. Vérifiez avec la salle.</b>}{o.note && <div className="note">{o.note}</div>}
        {lines.map(({ l, i }) => { const k = `${o.id}-${i}`; return <div key={i} className={`line s${l.step}`}><span><b>{lineText(l)}</b><br /><span className="sm">{LABEL[l.step]}</span></span>
          {miss === k ? <span className="acts"><button onClick={() => { step(o, [i], -1); setMiss(null); }}>Confirmer</button><button className="ghost" onClick={() => setMiss(null)}>Non</button></span>
            : open(l) ? <span className="acts"><button className="ghost" aria-label={`${l.name} indisponible`} onClick={() => setMiss(k)}>Indisponible</button><button className="go" onClick={() => step(o, [i], 2)}>Prêt</button></span> : l.step === 2 && <button className="ghost" onClick={() => step(o, [i], 1)}>Pas encore prêt</button>}</div>; })}
        <div className="acts">{!live ? <button onClick={() => step(o, rest, -1)}>Retirer</button> : <>{fresh.length > 0 && <button onClick={() => step(o, fresh, 1)}>Commencer</button>}{rest.length > 1 && <button className="go" onClick={() => step(o, rest, 2)}>Tout est prêt</button>}</>}</div></article>; })}</div>
    {done.length > 0 && <div className="pan" style={{ marginTop: 24 }}><h2>Prêt, à emporter en salle</h2><ul>{done.map(({ o, lines }) => <li key={o.id}><div><b>Table {o.table}</b> : {lines.map(({ l }) => lineText(l)).join(', ')}</div><button className="ghost" onClick={() => step(o, lines.map((x) => x.i), 1)}>Pas encore prêt</button></li>)}</ul></div>}
    <p className="soft sm" style={{ marginTop: 18 }}>Touchez l'écran une fois pour autoriser le son. « Prêt » prévient les serveurs. Réglez l'appareil pour que son écran ne s'éteigne pas.</p></>;
}
