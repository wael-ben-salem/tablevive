import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Header, PinGate, Toasts } from './ui/Shell';
import { tasks } from './domain/estimate';
import { pending } from './domain/orders';
import { CALL_LABEL } from './domain/types';
import { useRestaurant } from './store/restaurant';
import FloorPage from './pages/FloorPage';
import EditorPage from './pages/EditorPage';
import ServerPage from './pages/ServerPage';
import { GuestPage, QrPage } from './pages/GuestPage';
import LinePage from './pages/LinePage';
import QueuePage from './pages/QueuePage';
import KitchenPage from './pages/KitchenPage';
import MenuPage from './pages/MenuPage';
import OwnerPage from './pages/OwnerPage';
import SettingsPage from './pages/SettingsPage';

/** Le détecteur est trop lourd pour la démonstration en un seul fichier. */
const VIDEO = import.meta.env.MODE !== 'page', VideoPage = VIDEO ? lazy(() => import('./pages/VideoPage')) : () => null;
const ROUTES = ['salle', 'video', 'mon-restaurant', 'serveur', 'cuisine', 'client', 'carte', 'accueil', 'patron', 'reglages'] as const;
type Route = (typeof ROUTES)[number];
const NAMES: Record<Route, string> = { salle: 'Salle', video: 'Vidéo réelle', 'mon-restaurant': 'Mon restaurant', serveur: 'Serveur', cuisine: 'Cuisine', client: 'Client', carte: 'Carte', accueil: 'Accueil', patron: 'Patron', reglages: 'Réglages' };
const PAGES: Record<Route, () => React.ReactNode> = { salle: FloorPage, video: () => <Suspense fallback={<p>Chargement…</p>}><VideoPage /></Suspense>, 'mon-restaurant': EditorPage, serveur: ServerPage, cuisine: KitchenPage, client: QrPage, carte: MenuPage, accueil: QueuePage, patron: OwnerPage, reglages: SettingsPage };
function read(): { route: Route; table: number | null; line: boolean } {
  const h = location.hash.slice(1), m = /^table-(\d+)$/.exec(h);
  return { line: h === 'file', table: m ? Number(m[1]) : null, route: ROUTES.find((r) => r === h) ?? 'salle' };
}
export default function App() {
  const [{ route, table, line }, go] = useState(read), nav = useRef<HTMLDivElement>(null), ready = useRestaurant((s) => s.mode !== 'server' || s.state.layout != null);
  const count = useRestaurant((s) => tasks(s.state, CALL_LABEL).filter((t) => t.rank < 2).length), queue = useRestaurant((s) => s.state.queue.length), cooking = useRestaurant((s) => s.state.orders.filter(pending).length);
  useEffect(() => { const f = () => { go(read()); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => { const a = nav.current?.querySelector<HTMLElement>('[aria-current]'); if (a) nav.current!.scrollLeft = a.offsetLeft - 40; }, [route]);
  if (!ready) return null;
  if (table != null) return <main className="w solo"><GuestPage id={table} solo /></main>;
  if (line) return <main className="w solo"><LinePage /></main>;
  const Page = PAGES[route];
  return <><Header trial={route === 'video'} /><nav><div className="w" ref={nav}>{ROUTES.filter((r) => VIDEO || r !== 'video').map((r) => <a key={r} href={'#' + r} aria-current={r === route ? 'page' : undefined}>{NAMES[r]}{r === 'serveur' && count > 0 && <> <b>{count}</b></>}{r === 'cuisine' && cooking > 0 && <> <b>{cooking}</b></>}{r === 'accueil' && queue > 0 && <> ({queue})</>}</a>)}</div></nav><Toasts /><main className="w"><Page /></main><PinGate /></>;
}
