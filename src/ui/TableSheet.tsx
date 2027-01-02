import { useEffect } from 'react';
import { secondsLeft } from '../domain/estimate';
import { lineText, orderTotal, tableOrders } from '../domain/orders';
import { PHASES, type Action } from '../domain/types';
import { dispatch, useRestaurant } from '../store/restaurant';
import { countdown, euros, people, span } from './format';

/** Actions sur la table choisie, en bas de l'écran. */
export default function TableSheet({ id, close }: { id: number; close: () => void }) {
  const s = useRestaurant((x) => x.state), t = s.tables.find((x) => x.id === id);
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [close]);
  if (!t) return null;
  const act = (a: Action, done = false) => () => { dispatch(a); if (done) close(); }, orders = tableOrders(s, id), held = s.queue.find((q) => q.id === t.heldFor);
  return <div id="sheet" role="region" aria-label="Table choisie"><div className="w"><div className="row"><h2 style={{ flex: 1 }}>Table {id}, {t.seats} places</h2><button className="ghost" onClick={close}>Fermer</button></div>
    {t.status === 'free' && (held ? <><p>Gardée pour {held.name}.</p><div className="acts"><button className="go" onClick={act({ type: 'queueSeat', party: held.id })}>Installer ces clients</button></div></> : <><p>Combien de personnes s'installent ?</p><div className="acts">{Array.from({ length: t.seats }, (_, i) => <button key={i} className="go" onClick={act({ type: 'seat', table: id, guests: i + 1 })}>{i + 1}</button>)}</div></>)}
    {t.status === 'dirty' && <><p>À débarrasser depuis {span(s.now - t.since)}.</p><div className="acts"><button className="go" onClick={act({ type: 'clean', table: id }, true)}>Table propre</button></div></>}
    {t.status === 'busy' && <><p>{people(t.guests)}, {PHASES[t.phase].toLowerCase()}. {t.visitedAt == null ? `Premier passage : ${countdown(s, t)}` : `À table depuis ${span(s.now - t.since)}, se libère dans environ ${span(secondsLeft(s, t))}`}.</p>{orders.length > 0 && <p className="sm">Commandé par QR code : {orders.flatMap((o) => o.lines).filter((l) => l.step >= 0).map(lineText).join(', ')}. Total : <b>{euros(orderTotal(orders), s.settings.currency)}</b>.</p>}<div className="acts">{(t.visitedAt == null || t.call) && <button className="go" onClick={act({ type: 'visit', table: id }, true)}>Un serveur est passé</button>}{t.phase < 4 && <button onClick={act({ type: 'phase', table: id, phase: t.phase + 1 })}>{PHASES[t.phase + 1]}</button>}<button onClick={act({ type: 'leave', table: id }, true)}>Les clients sont partis</button></div></>}
  </div></div>;
}
