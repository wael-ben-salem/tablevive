import qrcode from 'qrcode-generator';
import { useMemo, useState } from 'react';
import { isLate } from '../domain/estimate';
import { CALL_LABEL } from '../domain/types';
import { onClaude } from '../services/claude';
import { dispatch, useRestaurant } from '../store/restaurant';
import { mmss } from '../ui/format';

/** Adresse publique de la page, à imprimer dans les QR codes. Sur claude.ai la page tourne dans un cadre : l'adresse est donnée au build. */
const base = () => (onClaude() ? import.meta.env.VITE_PAGE_URL : '') || location.href.split('#')[0];
export function GuestPage({ id, solo }: { id: number; solo?: boolean }) {
  const s = useRestaurant((x) => x.state), mode = useRestaurant((x) => x.mode), link = useRestaurant((x) => x.link), t = s.tables.find((x) => x.id === id), [bill, setBill] = useState(false), [pay, setPay] = useState<'carte' | 'especes'>('carte'), [split, setSplit] = useState(1);
  if (!t) return <div className="phone"><div className="scr"><h2>{mode === 'server' || !solo ? "Cette table n'existe pas." : 'Table introuvable'}</h2></div></div>;
  const late = isLate(s, t), call = (kind: 'serveur' | 'eau' | 'pain') => () => dispatch({ type: 'call', table: id, kind });
  return <div className="phone"><div className="scr"><h2>Table {id}</h2>
    {t.status === 'free' && <div className="card g"><h3>Bienvenue</h3><div>Installez-vous, un serveur arrive.</div></div>}{t.status === 'dirty' && <div className="card o"><h3>Merci de votre visite</h3><div>À bientôt.</div></div>}
    {t.status === 'busy' && t.call && <div className="card y"><h3>{t.claimedBy ? `${t.claimedBy} arrive` : 'Demande envoyée'}</h3><div>{CALL_LABEL[t.call.kind]}{t.call.pay && (t.call.pay === 'carte' ? ', par carte' : ', en espèces')}{(t.call.split ?? 1) > 1 && `, en ${t.call.split} parts`}, il y a {mmss(s.now - t.call.at)}.</div><button className="ghost" onClick={() => dispatch({ type: 'uncall', table: id })}>Annuler la demande</button></div>}
    {t.status === 'busy' && !t.call && (bill ? <div className="card"><h3>Votre addition</h3><div className="choice" role="group" aria-label="Moyen de paiement"><button aria-pressed={pay === 'carte'} onClick={() => setPay('carte')}>Carte</button><button aria-pressed={pay === 'especes'} onClick={() => setPay('especes')}>Espèces</button></div><div className="row"><span style={{ flex: 1 }}>{split > 1 ? `Partagée en ${split}` : 'Une seule addition'}</span><button aria-label="Moins de parts" disabled={split < 2} onClick={() => setSplit(split - 1)}>−</button><button aria-label="Plus de parts" disabled={split > 11} onClick={() => setSplit(split + 1)}>+</button></div><button className="go tall" onClick={() => { dispatch({ type: 'call', table: id, kind: 'addition', pay, split }); setBill(false); }}>Envoyer la demande</button><button className="ghost" onClick={() => setBill(false)}>Retour</button></div> : <>
      {t.visitedAt == null ? <div className="card"><h3>{late ? "Désolés pour l'attente" : 'Un serveur va passer'}</h3><div>{late ? "Toute l'équipe vient d'être prévenue." : "L'équipe sait que vous êtes installés."}</div></div> : <div className="card g"><h3>{t.phase > 3 ? 'Addition en cours' : 'Bon appétit'}</h3><div>Besoin de quelque chose ? Nul besoin de lever la main.</div></div>}
      <button className="go tall" onClick={call('serveur')}>Appeler un serveur</button><button className="tall" onClick={() => setBill(true)}>Demander l'addition</button><div className="choice"><button onClick={call('eau')}>De l'eau</button><button onClick={call('pain')}>Du pain</button></div></>)}
    <p className="soft sm" style={{ marginTop: 'auto' }}>{solo && link === 'lost' ? 'Connexion perdue, nouvel essai en cours.' : solo && mode === 'local' ? "Essai sur cet appareil seulement : personne ne reçoit la demande." : "Aucune donnée personnelle n'est demandée."}</p></div></div>;
}
export function QrPage() {
  const tables = useRestaurant((x) => x.state.tables), claude = onClaude(), [pick, setId] = useState(tables[0]?.id ?? 1), id = tables.some((t) => t.id === pick) ? pick : tables[0]?.id ?? 1, url = `${base()}#table-${id}`;
  const svg = useMemo(() => { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }, [url]);
  return <div className="two"><div className="side"><h2>Le QR code posé sur la table</h2><p className="soft">Le client le scanne, sans installer d'application, pour appeler un serveur ou demander l'addition, en choisissant le paiement et le partage.</p><label>Table<select id="qr-table" value={id} onChange={(e) => setId(Number(e.target.value))}>{tables.map((t) => <option key={t.id} value={t.id}>Table {t.id}</option>)}</select></label>
    <div className="qr"><div dangerouslySetInnerHTML={{ __html: svg }} /><b style={{ fontSize: 26 }}>Table {id}</b><span>Scannez pour appeler un serveur</span></div>
    <p className="soft sm">{claude ? 'Touchez d\'abord « Relier un téléphone », puis scannez avec un téléphone connecté au même compte Claude.' : ['localhost', '127.0.0.1'].includes(location.hostname) ? "Pour scanner ce code, ouvrez l'application avec l'adresse réseau affichée au démarrage du serveur, pas « localhost »." : 'Le téléphone doit pouvoir joindre ce serveur, par exemple sur le même Wi-Fi.'}</p></div><GuestPage key={id} id={id} /></div>;
}
