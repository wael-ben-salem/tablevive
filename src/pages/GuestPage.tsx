import { useState } from 'react';
import { isLate } from '../domain/estimate';
import { CALL_LABEL } from '../domain/types';
import { dispatch, useRestaurant } from '../store/restaurant';
import { mmss } from '../ui/format';
import { QrCard } from '../ui/Qr';
import { MyOrders, OrderMenu } from './GuestOrder';

export function GuestPage({ id, solo }: { id: number; solo?: boolean }) {
  const s = useRestaurant((x) => x.state), mode = useRestaurant((x) => x.mode), link = useRestaurant((x) => x.link), joining = useRestaurant((x) => x.joining), t = s.tables.find((x) => x.id === id), [bill, setBill] = useState(false), [pay, setPay] = useState<'carte' | 'especes'>('carte'), [split, setSplit] = useState(1), [ordering, setOrdering] = useState(false);
  if (solo && joining) return <div className="phone"><div className="scr"><h2>Connexion…</h2></div></div>;
  if (!t) return <div className="phone"><div className="scr"><h2>{mode === 'server' || !solo ? "Cette table n'existe pas." : 'Table introuvable'}</h2></div></div>;
  if (ordering) return <div className="phone"><div className="scr"><OrderMenu key={t.since} s={s} t={t} back={() => setOrdering(false)} /></div></div>;
  const menu = s.menu.dishes.some((d) => d.allergens != null) && t.status !== 'dirty', canOrder = s.menu.open && t.status === 'busy';
  const late = isLate(s, t), call = (kind: 'serveur' | 'eau' | 'pain') => () => dispatch({ type: 'call', table: id, kind });
  return <div className="phone"><div className="scr"><h2>Table {id}</h2>
    {t.status === 'free' && <div className="card g"><h3>Bienvenue</h3><div>Installez-vous, un serveur arrive.</div></div>}{t.status === 'dirty' && <div className="card o"><h3>Merci de votre visite</h3><div>À bientôt.</div></div>}
    {menu && <button className="go tall" onClick={() => setOrdering(true)}>{canOrder ? 'Voir la carte et commander' : 'Voir la carte'}</button>}
    <MyOrders s={s} t={t} />
    {t.status === 'busy' && t.call && <div className="card y"><h3>{t.claimedBy ? `${t.claimedBy} arrive` : 'Demande envoyée'}</h3><div>{CALL_LABEL[t.call.kind]}{t.call.pay && (t.call.pay === 'carte' ? ', par carte' : ', en espèces')}{(t.call.split ?? 1) > 1 && `, en ${t.call.split} parts`}, il y a {mmss(s.now - t.call.at)}.</div><button className="ghost" onClick={() => dispatch({ type: 'uncall', table: id })}>Annuler la demande</button></div>}
    {t.status === 'busy' && !t.call && (bill ? <div className="card"><h3>Votre addition</h3><div className="choice" role="group" aria-label="Moyen de paiement"><button aria-pressed={pay === 'carte'} onClick={() => setPay('carte')}>Carte</button><button aria-pressed={pay === 'especes'} onClick={() => setPay('especes')}>Espèces</button></div><div className="row"><span style={{ flex: 1 }}>{split > 1 ? `Partagée en ${split}` : 'Une seule addition'}</span><button aria-label="Moins de parts" disabled={split < 2} onClick={() => setSplit(split - 1)}>−</button><button aria-label="Plus de parts" disabled={split > 11} onClick={() => setSplit(split + 1)}>+</button></div><button className="go tall" onClick={() => { dispatch({ type: 'call', table: id, kind: 'addition', pay, split }); setBill(false); }}>Envoyer la demande</button><button className="ghost" onClick={() => setBill(false)}>Retour</button></div> : <>
      {t.visitedAt == null ? <div className="card"><h3>{late ? "Désolés pour l'attente" : 'Un serveur va passer'}</h3><div>{late ? "Toute l'équipe vient d'être prévenue." : "L'équipe sait que vous êtes installés."}</div></div> : <div className="card g"><h3>{t.phase > 3 ? 'Addition en cours' : 'Bon appétit'}</h3><div>Besoin de quelque chose ? Nul besoin de lever la main.</div></div>}
      {t.visitedAt != null && t.phase > 1 && (t.mood ? <div className="card"><b>{t.mood === 'bad' ? (t.unhappy ? 'Merci de nous le dire. Quelqu\'un vient vous voir.' : 'Merci de nous l\'avoir dit.') : 'Merci pour votre avis.'}</b></div> : <div className="card"><b>Tout se passe bien ?</b><div className="choice">{([['good', 'Très bien'], ['ok', 'Correct'], ['bad', 'Déçu']] as const).map(([mood, l]) => <button key={mood} onClick={() => dispatch({ type: 'feedback', table: id, mood })}>{l}</button>)}</div></div>)}
      <button className={menu ? 'tall' : 'go tall'} onClick={call('serveur')}>Appeler un serveur</button><button className="tall" onClick={() => setBill(true)}>Demander l'addition</button><div className="choice"><button onClick={call('eau')}>De l'eau</button><button onClick={call('pain')}>Du pain</button></div></>)}
    <p className="soft sm" style={{ marginTop: 'auto' }}>{solo && link === 'lost' ? 'Connexion perdue, nouvel essai en cours.' : solo && mode === 'local' ? "Essai sur cet appareil seulement : personne ne reçoit la demande." : "Aucune donnée personnelle n'est demandée."}</p></div></div>;
}
export function QrPage() {
  const tables = useRestaurant((x) => x.state.tables), [pick, setId] = useState(tables[0]?.id ?? 1), id = tables.some((t) => t.id === pick) ? pick : tables[0]?.id ?? 1;
  return <div className="two"><div className="side"><h2>Le QR code posé sur la table</h2><p className="soft">Le client le scanne, sans installer d'application, pour voir la carte, commander, appeler un serveur ou demander l'addition, en choisissant le paiement et le partage.</p><label>Table<select id="qr-table" value={id} onChange={(e) => setId(Number(e.target.value))}>{tables.map((t) => <option key={t.id} value={t.id}>Table {t.id}</option>)}</select></label>
    <QrCard hash={`table-${id}`} title={`Table ${id}`} text="Scannez pour commander ou appeler un serveur" /></div><GuestPage key={id} id={id} /></div>;
}
