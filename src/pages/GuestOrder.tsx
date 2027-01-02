import { useEffect, useMemo, useState } from 'react';
import { newCode } from '../domain/engine';
import { allergenText, byCategory, visible } from '../domain/menu';
import { lineText, orderTotal, tableOrders } from '../domain/orders';
import type { State, Table } from '../domain/types';
import { session } from '../services/storage';
import { dispatch } from '../store/restaurant';
import { euros } from '../ui/format';

const STEP = { [-1]: 'Plus disponible', 0: 'Reçu', 1: 'En préparation', 2: 'Prêt, il arrive', 3: 'Servi' } as const;
/** Ce que la table a déjà commandé, suivi en direct. Visible par tous les téléphones de la table. */
export function MyOrders({ s, t }: { s: State; t: Table }) {
  const list = tableOrders(s, t.id), cur = s.settings.currency; if (!list.length) return null;
  return <div className="card"><h3>Vos commandes</h3>{list.map((o) => <div key={o.key} className="ord">{o.lines.map((l, i) => <div key={i} className={`line s${l.step}`}><span>{lineText(l)}</span><b className="sm">{STEP[l.step]}</b></div>)}{o.note && <div className="sm soft">« {o.note} »</div>}
    {o.lines.some((l) => l.step < 0) && <div className="sm">Un serveur vient vous proposer autre chose.</div>}{o.lines.every((l) => l.step === 0) && <button className="ghost" onClick={() => dispatch({ type: 'orderCancel', table: t.id, key: o.key })}>Annuler cette commande</button>}</div>)}
    <div className="row"><span style={{ flex: 1 }}>Commandé ici</span><b>{euros(orderTotal(list), cur)}</b></div><div className="sm soft">L'addition remise par le serveur fait foi.</div></div>;
}

interface Draft { since: number; key: string; items: Record<number, number>; note: string; sent: boolean }
/** Le panier survit à un rechargement, mais pas au groupe suivant. Sa clé évite de commander deux fois. */
function useDraft(s: State, t: Table) {
  const K = `suivi-tables/panier-${t.id}`, blank = (): Draft => ({ since: t.since, key: newCode(), items: {}, note: '', sent: false });
  const [d, set] = useState<Draft>(() => { try { const r = JSON.parse(session.get(K) ?? 'null') as Draft | null; if (r && r.since === t.since && r.items && !s.orders.some((o) => o.key === r.key)) return r; } catch { /* panier illisible */ } return blank(); });
  const save = (n: Draft) => { set(n); session.set(K, JSON.stringify(n)); };
  return { d, save, clear: () => save(blank()) };
}

export function OrderMenu({ s, t, back }: { s: State; t: Table; back: () => void }) {
  const { d, save, clear } = useDraft(s, t), [cart, setCart] = useState(false), [slow, setSlow] = useState(false), cur = s.settings.currency;
  const dishes = useMemo(() => visible(s.menu), [s.menu]), can = s.menu.open && t.status === 'busy', picked = dishes.filter((x) => d.items[x.id] > 0), gone = picked.filter((x) => x.soldOut), count = picked.reduce((n, x) => n + d.items[x.id], 0), total = picked.reduce((n, x) => n + d.items[x.id] * x.price, 0);
  const arrived = s.orders.some((o) => o.key === d.key), put = (id: number, n: number) => { setSlow(false); save({ ...d, sent: false, items: { ...d.items, [id]: Math.max(0, Math.min(20, n)) } }); };
  /* On ne dit « envoyée » que lorsque la commande est revenue du serveur. */
  useEffect(() => { if (arrived) { clear(); back(); } }, [arrived]);
  useEffect(() => { if (!d.sent) return; const h = setTimeout(() => setSlow(true), 6000); return () => clearTimeout(h); }, [d.sent, d.key]);
  const send = () => { setSlow(false); save({ ...d, sent: true }); dispatch({ type: 'order', table: t.id, key: d.key, note: d.note, lines: picked.map((x) => ({ dish: x.id, qty: d.items[x.id], price: x.price })) }); };
  const stepper = (id: number, name: string) => <div className="qty"><button aria-label={`Retirer ${name}`} disabled={!d.items[id]} onClick={() => put(id, d.items[id] - 1)}>−</button><b aria-live="polite">{d.items[id] ?? 0}</b><button aria-label={`Ajouter ${name}`} disabled={d.items[id] >= 20} onClick={() => put(id, (d.items[id] ?? 0) + 1)}>+</button></div>;
  if (cart) return <><h2>Votre commande</h2>
    {picked.map((x) => <div key={x.id} className="dish"><div><b>{x.name}</b><div className="sm">{euros(x.price * d.items[x.id], cur)}</div><div className="sm soft">{allergenText(x)}</div>{x.soldOut && <b className="sm">Ce plat vient d'être épuisé. Retirez-le pour continuer.</b>}</div>{stepper(x.id, x.name)}</div>)}
    {!picked.length && <p>Votre commande est vide.</p>}
    <label>Précision pour la cuisine<input id="o-note" maxLength={140} placeholder="Cuisson à point, sans oignon…" value={d.note} onChange={(e) => save({ ...d, sent: false, note: e.target.value })} /></label>
    <div className="card o sm"><b>Une allergie ?</b><div>Parlez-en à un serveur avant d'envoyer, même si vous l'écrivez ici.</div></div>
    {picked.some((x) => x.alcohol) && <div className="card y sm">La vente d'alcool est interdite aux moins de 18 ans. Le serveur peut demander un justificatif.</div>}
    {slow && <div className="card r sm" role="alert"><b>La commande n'est pas confirmée.</b><div>Vérifiez-la et renvoyez-la : elle ne sera pas comptée deux fois. Sinon, appelez un serveur.</div></div>}
    <button className="go tall" disabled={!can || !count || !!gone.length || (d.sent && !slow)} onClick={send}>{d.sent && !slow ? 'Envoi…' : slow ? 'Renvoyer' : `Envoyer en cuisine, ${euros(total, cur)}`}</button><button className="ghost" onClick={() => setCart(false)}>Retour à la carte</button></>;
  return <><div className="row"><h2 style={{ flex: 1 }}>La carte</h2><button className="ghost" onClick={back}>Retour</button></div>
    {!can && <div className="card y sm">{t.status === 'busy' ? 'La commande par téléphone est fermée pour le moment. Un serveur prend votre commande.' : 'Vous pourrez commander ici dès qu\'un serveur vous aura installés.'}</div>}
    {byCategory(dishes).map(([cat, list]) => <section key={cat}><h3>{cat}</h3>{list.map((x) => <div key={x.id} className={`dish${x.soldOut ? ' off' : ''}`}><div><b>{x.name}</b>{x.text && <div className="sm">{x.text}</div>}<div className="sm soft">{allergenText(x)}</div>{x.origin && <div className="sm soft">Origine de la viande : {x.origin}</div>}<b className="num">{euros(x.price, cur)}</b></div>{x.soldOut ? <b className="sm">Épuisé</b> : can && stepper(x.id, x.name)}</div>)}</section>)}
    <p className="soft sm">Prix service compris. Les préparations se font dans la même cuisine : des traces d'autres allergènes sont possibles. Carte papier disponible auprès de l'équipe.</p>
    {can && count > 0 && <button className="go tall cart" onClick={() => setCart(true)}>Voir ma commande ({count}), {euros(total, cur)}</button>}</>;
}
