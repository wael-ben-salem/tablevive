import { lazy, useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { Player, ROLE, type Pick, type Show } from '../camera/player';
import '../camera/video.css';
import { toCsv, type TableReport } from '../camera/report';
import type { Pt } from '../camera/room';
import type { Shape } from '../domain/layout';
import { newCode } from '../domain/engine';
import { tasks, waits } from '../domain/estimate';
import { toE164 } from '../domain/phone';
import { CALL_LABEL, type Action, type State } from '../domain/types';
import { ring, say } from '../services/sound';
import { hush, live, toast, trySms, useRestaurant } from '../store/restaurant';
import { clock, countdown, mmss, people, span, tableLabel } from '../ui/format';
import Stage from '../ui/Stage';
import Plan2D from '../ui/Plan2D';
import * as editor from '../store/editor';
import { DONE } from './FloorPage';

const LiveScene = lazy(() => import('../scene/LiveScene'));
const SAMPLE = '/models/exemple.mp4', FAST = 1 / 6;
const SHOW: [keyof Show, string][] = [['people', 'Personnes'], ['chairs', 'Chaises'], ['trails', 'Trajets'], ['blur', 'Flouter les visages']];
const noop = () => {};
const secs = (v: number) => (v < 60 ? `${Math.round(v)} s` : `${Math.floor(v / 60)} min ${String(Math.round(v) % 60).padStart(2, '0')}`);
const memo = { key: (f?: File) => 'suivi-tables/zones/' + (f ? `${f.name}/${f.size}` : 'exemple'), get(f?: File) { try { return localStorage.getItem(this.key(f)); } catch { return null; } }, set(f: File | undefined, v: string) { try { localStorage.setItem(this.key(f), v); } catch { /* pour cette visite seulement */ } } };

/** Bilan de la vidéo, par table. */
function Report({ list, done, slow, name }: { list: TableReport[]; done: boolean; slow: number; name: string }) {
  const all = list.flatMap((t) => t.stays), open = list.some((t) => t.open), firsts = all.flatMap((x) => (x.first == null || x.early ? [] : [x.first])), sum = (k: 'visits' | 'maybe') => list.reduce((s, t) => s + t[k], 0);
  const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([toCsv(list)], { type: 'text/csv' })); a.download = `bilan-${name.replace(/\.[^.]*$/, '').replace(/[^\p{L}\d-]+/gu, '-') || 'video'}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); };
  return <section className="pan" id="bilan"><div className="row"><h2 style={{ flex: 1 }}>Bilan de la vidéo</h2><button onClick={save} disabled={!all.length}>Télécharger pour Excel</button></div>
    {!all.length ? <p>{done ? 'Personne ne s\'est installé à une table.' : 'Le bilan se remplit pendant l\'analyse.'}</p> : <><div className="kp" style={{ margin: 0 }}>{([[all.length, all.length > 1 ? 'groupes vus à table' : 'groupe vu à table'], [firsts.length ? secs(firsts.reduce((a, b) => a + b, 0) / firsts.length) : '–', 'attente moyenne avant le premier passage'], [`${sum('visits')}${sum('maybe') ? ` + ${sum('maybe')} ?` : ''}`, 'passages de serveur']] as const).map(([a, b]) => <div key={b}><b>{a}</b><span className="soft sm">{b}</span></div>)}</div>
      <div className="wide"><table><thead><tr><th>Table</th><th>Arrivée</th><th>Durée à table</th><th>Clients</th><th>Premier passage</th><th>Passages</th></tr></thead><tbody>{list.flatMap((t) => (t.stays.length ? t.stays.map((x, i) => <tr key={`${t.id}-${i}`}><th>Table {t.id}</th><td>{x.early ? 'avant le début' : mmss(x.from)}</td><td>{x.early || x.late ? 'au moins ' : ''}{secs(x.to - x.from)}</td><td>{x.guests}</td><td>{x.first == null ? 'aucun' : x.early ? `vu à ${mmss(x.from + x.first)}` : `après ${secs(x.first)}`}</td><td>{x.sure}{x.maybe ? ` + ${x.maybe} ?` : ''}</td></tr>) : [<tr key={t.id}><th>Table {t.id}</th><td colSpan={5}>restée libre</td></tr>]))}</tbody></table></div></>}
    <p className="soft sm">{!done && 'Mesures provisoires, analyse en cours. '}{slow < 1 && 'Vidéo accélérée : ces durées sont celles du fichier, pas de la vraie salle. '}{open && '« Au moins » : les clients étaient là avant le début, ou encore là à la fin. '}« ? » : passage estimé. Corrigez une personne ou une zone et le bilan est refait. Les mesures sont par table, jamais par serveur.</p></section>;
}

/** Quatre chiffres et le plan dessiné à partir de l'image. */
function Room({ s, contours, onPick }: { s: State; contours: 'attente' | 'oui' | 'non'; onPick: (id: number) => void }) {
  const busy = s.tables.filter((t) => t.status === 'busy'), seats = s.tables.reduce((a, t) => a + t.seats, 0), guests = busy.reduce((a, t) => a + t.guests, 0), time = busy.reduce((a, t) => a + s.now - t.since, 0), old = [...busy].sort((a, b) => a.since - b.since)[0], free = s.tables.filter((t) => t.status === 'free').length;
  const keep = () => { editor.open(live().layout); editor.replace({ ...structuredClone(s.layout), name: live().layout.name }); toast('Plan de la vidéo ouvert. Corrigez-le, puis appliquez-le pour le garder.'); location.hash = 'mon-restaurant'; };
  return <div className="pan" id="plan-video"><h2>Plan de la salle</h2><div className="kp four">{([[`${busy.length} sur ${s.tables.length}`, 'tables occupées', `${free} libre${free > 1 ? 's' : ''}`], [`${guests} / ${seats}`, 'clients assis', `${Math.max(0, seats - guests)} places libres`], [`${seats ? Math.round((guests / seats) * 100) : 0} %`, 'des places prises', ''], [busy.length ? mmss(time / busy.length) : '–', 'à table en moyenne', old ? `La plus longue : table ${old.id}, ${mmss(s.now - old.since)}` : '']] as const).map(([a, b, c]) => <div key={b}><b>{a}</b><span className="sm">{b}</span>{c && <span className="soft sm">{c}</span>}</div>)}</div>
    {s.tables.length > 0 && <><Plan2D l={s.layout} s={s} onPick={onPick} detail /><button className="go" onClick={keep}>Garder comme plan du restaurant</button><p className="soft sm">{contours === 'attente' ? 'Lecture de la forme des tables… ' : contours === 'non' ? 'Forme des tables non lue : lancez « npm run camera:model » pour installer le modèle. ' : ''}Dessiné à partir de l'image : distances approximatives. Touchez une table pour changer sa forme ou ses places. Le bouton ouvre l'éditeur, rien ne change dans votre service avant votre accord.</p></>}</div>;
}

export default function VideoPage() {
  const sms = useRestaurant((s) => s.sms), canvas = useRef<HTMLCanvasElement>(null), player = useRef<Player | null>(null), start = useRef<{ x: number; y: number } | null>(null), phones = useRef(new Map<string, string>());
  const [, redraw] = useState(0), [source, setSource] = useState<{ url: string; file?: File } | null>(null), [slow, setSlow] = useState(1), [pace, setPace] = useState(20), [show, setShow] = useState<Show>({ people: true, chairs: true, trails: false, blur: true }), [twin, setTwin] = useState(false), [adding, setAdding] = useState(false), [pick, setPick] = useState<Pick>(null), [name, setName] = useState(''), [size, setSize] = useState(2), [phone, setPhone] = useState(''), [bad, setBad] = useState(false), [over, setOver] = useState(false), [fencing, setFencing] = useState<number | null>(null), corner = useRef<{ id: number; poly: Pt[]; i: number } | null>(null), edits = useRef(0);
  const p = player.current, studio = p?.studio ?? null, s: State | null = studio?.state ?? null;
  const read = useCallback(() => player.current?.studio?.state ?? live(), []), choose = useCallback((id: number) => setPick({ table: id }), []);

  useEffect(() => { hush(true); const id = setInterval(() => redraw((n) => n + 1), 250); return () => { hush(false); clearInterval(id); }; }, []);
  useEffect(() => {
    if (!source) return; setPick(null); setFencing(null); edits.current = 0; phones.current.clear();
    const x = new Player(canvas.current!, source.file ? URL.createObjectURL(source.file) : source.url, slow, live().now, (st) => {
      st.restore(memo.get(source.file));
      st.engine.onNotice = (n) => { toast(n.text, n.level); x.flash(n.text, n.level === 'alert'); if (live().settings.sound) ring(n.level === 'alert'); say(n.text); };
      st.engine.onReady = (q) => {
        const to = phones.current.get(q.code); phones.current.delete(q.code); if (!to) return;
        void trySms(to, q.table!).then((ok) => { const g = st.state.queue.find((y) => y.code === q.code); if (g) g.sms = ok ? 'sent' : 'failed'; if (!ok) toast(`Le SMS pour ${q.name} n'est pas parti. La cause s'affiche dans la fenêtre du serveur.`, 'alert'); });
      };
    });
    player.current = x; redraw((n) => n + 1); return () => { x.close(); if (player.current === x) player.current = null; };
  }, [source, slow]);
  useEffect(() => { if (studio && studio.edits !== edits.current) { edits.current = studio.edits; memo.set(source?.file, studio.save()); } });
  useEffect(() => { if (studio) studio.pace = pace; }, [studio, pace]);
  useEffect(() => { if (p) { p.show = show; p.pick = pick; } }, [p, show, pick]);

  const act = (a: Action) => { studio?.dispatch(a); redraw((n) => n + 1); };
  const open = (f?: File | null) => { if (f) { setSlow(1); setSource({ url: '', file: f }); } };
  const at = (e: PointerEvent<HTMLCanvasElement>) => { const c = e.currentTarget, r = c.getBoundingClientRect(), k = (c.width / r.width) / (p?.zoom ?? 1); return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }; };
  const queue = (e: FormEvent) => {
    e.preventDefault(); const to = phone.trim() ? toE164(phone) : null; if (phone.trim() && !to) { setBad(true); return; } setBad(false);
    const code = newCode(); if (to) phones.current.set(code, to); act({ type: 'queueAdd', name, size, code }); const q = studio?.state.queue.find((x) => x.code === code);
    if (to && q) { if (q.status === 'waiting') q.sms = 'planned'; else { phones.current.delete(code); toast('Une table est déjà libre : ce groupe entre tout de suite, sans SMS.'); } } setName(''); setPhone('');
  };
  const table = pick && 'table' in pick ? s?.tables.find((t) => t.id === pick.table) : undefined, person = pick && 'person' in pick ? pick.person : null, role = person && studio?.role(person);
  const todo = s ? tasks(s, CALL_LABEL) : [], wait = s ? waits(s) : null, roles = (p?.people ?? []).map((x) => studio!.role(x).kind), count = (k: string) => roles.filter((r) => r === k).length, n = (k: string) => s?.tables.filter((t) => t.status === k).length ?? 0;
  const status = !p ? '' : p.phase === 'error' ? p.error : p.phase === 'load' ? 'Ouverture de la vidéo et du détecteur…' : p.phase === 'find' ? (p.done ? `Recherche des tables, image ${p.done}…` : 'Chargement du détecteur…') : p.done < p.total ? `Analyse en cours, ${Math.round((p.done / p.total) * 100)} %. ${p.rate < 0.95 ? "La première lecture est ralentie pour suivre l'analyse, puis la vidéo repasse à sa vitesse." : 'Lecture en temps réel.'}` : `Vidéo entièrement analysée${p.loops ? `, passage ${p.loops + 1}` : ''}.`;
  const speed = p?.ms ? ` ${p.gpu ? 'Carte graphique' : 'Processeur'}, ${(1000 / p.ms).toFixed(p.ms > 200 ? 1 : 0).replace('.', ',')} image${1000 / p.ms >= 2 ? 's' : ''} analysée${1000 / p.ms >= 2 ? 's' : ''} par seconde.` : '';

  const files = <><label className="file">Choisir une vidéo<input type="file" accept="video/*" onChange={(e) => { open(e.target.files?.[0]); e.target.value = ''; }} /></label><button onClick={() => { setSlow(FAST); setSource({ url: SAMPLE }); }}>Vidéo d'exemple</button></>;
  if (!source) return <div className={`pan drop${over ? ' over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); open(e.dataTransfer.files[0]); }}><h2>Regardez une vraie salle avec les yeux de TableVive</h2><p>Déposez une vidéo de restaurant. TableVive y trouve les tables, les chaises, les clients et les serveurs, puis fait vivre un service d'essai : chrono, alertes, file d'attente et SMS.</p><div className="acts">{files}</div><p className="soft sm">La vidéo reste dans cet onglet. L'essai ne change rien à votre service.</p></div>;

  return <div className="salle video"><div className="side">
    <div className="bar">{files}{p?.phase === 'play' && <><button onClick={() => { p.toggle(); redraw((x) => x + 1); }}>{p.wanted ? 'Pause' : 'Lecture'}</button><button onClick={() => { p.record(); redraw((x) => x + 1); }}>{p.recording ? "Arrêter l'enregistrement" : 'Enregistrer un extrait'}</button><button aria-pressed={twin} onClick={() => setTwin(!twin)}>{twin ? 'Fermer le jumeau 3D' : 'Jumeau 3D'}</button></>}</div>
    <div className="eye"><canvas ref={canvas} width={960} height={540} className={adding || fencing != null ? 'draw' : ''} aria-label="Vidéo analysée. Les tables sont aussi dans la liste « Tables »."
      onPointerDown={(e) => { const c = at(e); start.current = c; const z = !adding && fencing == null && pick && 'table' in pick ? studio?.zones.find((x) => x.table === pick.table) : null, i = z?.poly?.findIndex((q) => Math.hypot(q.x - c.x, q.y - c.y) < 16) ?? -1; if (z && i >= 0) { corner.current = { id: z.table!, poly: [...z.poly!], i }; e.currentTarget.setPointerCapture(e.pointerId); } if (adding) e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { const k = corner.current; if (k && studio) { k.poly = k.poly.map((q, i) => (i === k.i ? at(e) : q)); const z = studio.zones.find((x) => x.table === k.id); if (z) z.poly = k.poly; return; } const a = start.current; if (!a || !adding || !p) return; const b = at(e); p.drag = { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) }; }}
      onPointerUp={(e) => { const a = start.current; start.current = null; if (!a || !p) return; if (corner.current) { studio?.fence(corner.current.id, corner.current.poly); corner.current = null; return; } if (fencing != null) { p.fence = [...(p.fence ?? []), at(e)]; redraw((x) => x + 1); return; } const d = p.drag; p.drag = null; if (adding) { if (d && d.x2 - d.x1 > 20 && d.y2 - d.y1 > 15 && studio) { setPick({ table: studio.add(d) }); setAdding(false); } return; } const c = at(e); setPick(p.hit(c.x, c.y)); }} /></div>
    <p className={p?.phase === 'error' ? 'warn' : 'soft sm'} role="status">{status}{p?.phase === 'play' && speed}</p>
    {s && <>{twin && <><Stage fallback={<Plan2D l={s.layout} s={s} onPick={choose} />}><LiveScene layout={s.layout} source={read} view="libre" blur={false} onPick={choose} onCrowd={noop} /></Stage><p className="soft sm">Cette salle 3D est construite à partir de la vidéo et suit son service. Les distances sont approximatives.</p></>}
      <div className="counts" style={{ margin: 0 }}>{([['free', 'Libres'], ['busy', 'Occupées'], ['dirty', 'À débarrasser']] as const).map(([k, l]) => <span key={k}><i style={{ background: `var(--${k})` }} />{l} : {n(k)}</span>)}{([['client', 'Clients'], ['serveur', 'Serveurs'], ['debout', 'Debout']] as const).map(([k, l]) => <span key={k}><i className="sq" style={{ borderColor: ROLE[k] }} />{l} : {count(k)}</span>)}</div>
      <div className="row">{SHOW.map(([k, l]) => <label key={k} className="sw"><input type="checkbox" checked={show[k]} onChange={(e) => setShow({ ...show, [k]: e.target.checked })} /> {l}</label>)}</div>
      <div className="f2"><label>Rythme de la vidéo<select id="v-slow" value={slow} onChange={(e) => setSlow(Number(e.target.value))}><option value={1}>Normal</option><option value={1 / 3}>Ralenti 3 fois</option><option value={FAST}>Ralenti 6 fois (vidéo accélérée)</option></select></label>
        <label>Temps du service<select id="v-pace" value={pace} onChange={(e) => setPace(Number(e.target.value))}><option value={1}>Réel</option><option value={20}>1 seconde vaut 20 secondes</option><option value={60}>1 seconde vaut 1 minute</option></select></label></div>
      <Report list={p!.report()} done={p!.done >= p!.total} slow={slow} name={source.file?.name ?? 'exemple'} />
      <p className="soft sm">Lu dans l'image : tables, chaises, personnes et vaisselle. Estimé : « serveur ? » et le nombre de places. Un serveur n'est sûr que si vous le montrez une fois : TableVive reconnaît ensuite la couleur de sa tenue.</p></>}
  </div>
  {s && studio && <div className="side">
    {person && role && <div className="pan first"><h2>{role.kind === 'serveur' ? (role.sure ? 'Serveur' : 'Sans doute un serveur') : role.kind === 'client' ? 'Client' : 'Personne debout'}</h2><p className="sm">Montrez un serveur une fois : sa tenue servira à reconnaître ses collègues, et leur passage arrêtera l'alerte.</p><div className="acts">{([['serveur', "C'est un serveur"], ['client', "C'est un client"], [null, 'Laisser estimer']] as const).map(([k, l]) => <button key={l} className={k === 'serveur' ? 'go' : ''} onClick={() => { studio.tell(person, k); setPick(null); }}>{l}</button>)}</div></div>}
    {table && <div className="pan first"><div className="row"><h2 style={{ flex: 1 }}>Table {table.id}</h2><button onClick={() => { setPick(null); setFencing(null); p!.fence = null; }}>Fermer</button></div><p>{tableLabel(s, table).replace(/^T\d+ /, '')}{table.status === 'busy' && `, ${people(table.guests)}`}</p>
      <div className="acts">{table.status === 'busy' && <><button className="go" onClick={() => act({ type: 'visit', table: table.id })}>Un serveur est passé</button><button onClick={() => act({ type: 'call', table: table.id, kind: 'addition', pay: 'carte' })}>Demander l'addition</button></>}{table.status === 'dirty' && <button className="go" onClick={() => act({ type: 'clean', table: table.id })}>Table propre</button>}<button onClick={() => { studio.remove(table.id); setPick(null); }}>Ce n'est pas une table</button></div>
      {fencing === table.id ? <><p className="sm">Touchez les coins de la zone sur la vidéo, autour de la table et de ses chaises. Trois points au moins.</p><div className="acts"><button className="go" disabled={(p?.fence?.length ?? 0) < 3} onClick={() => { studio.fence(table.id, p!.fence); p!.fence = null; setFencing(null); }}>Valider la zone</button><button onClick={() => { p!.fence = null; setFencing(null); }}>Annuler</button></div></> : <div className="acts"><button onClick={() => { setAdding(false); setFencing(table.id); p!.fence = []; }}>{studio.zones.find((z) => z.table === table.id)?.poly ? 'Retracer sa zone' : 'Tracer sa zone'}</button>{studio.zones.find((z) => z.table === table.id)?.poly && <><button onClick={() => studio.fence(table.id, null)}>Zone automatique</button><p className="sm">Glissez un point pour ajuster la zone.</p></>}</div>}
      <div className="f2"><label>Forme<select id="v-shape" value={s.layout.tables.find((t) => t.id === table.id)?.shape} onChange={(e) => { studio.reshape(table.id, e.target.value as Shape); redraw((x) => x + 1); }}><option value="carree">Droite</option><option value="ronde">Ronde</option></select></label>
      <label>Places<select id="v-seats" value={table.seats} onChange={(e) => { studio.resize(table.id, Number(e.target.value)); redraw((x) => x + 1); }}>{[2, 4, 6, 8].map((x) => <option key={x}>{x}</option>)}</select></label></div></div>}
    <Room s={s} contours={p!.contours} onPick={choose} />
    <div className="pan"><div className="row"><h2 style={{ flex: 1 }}>À traiter</h2><b className="num">{clock(s.now)}</b></div><ul>{todo.slice(0, 5).map((x) => <li key={x.table.id}><div><b><span className="dot" style={{ background: `var(--${x.tone === 'orange' ? 'dirty' : 'busy'})` }} />Table {x.table.id}</b><div className="sm soft">{x.text} · {x.countdown ? countdown(s, x.table) : mmss(s.now - x.since)}</div></div><button onClick={() => act({ type: x.done, table: x.table.id })}>{DONE[x.done]}</button></li>)}{!todo.length && <li>Rien à traiter pour le moment.</li>}</ul></div>
    <div className="pan"><h2>File d'attente</h2><form className="side" onSubmit={queue}><div className="form"><label>Nom<input id="v-name" required maxLength={24} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></label><label>Pers.<input id="v-size" type="number" min={1} max={8} required value={size} onChange={(e) => setSize(Number(e.target.value))} /></label><button className="go">Ajouter</button></div>
      {sms !== 'off' ? <label>Votre mobile, pour recevoir un vrai SMS<input id="v-phone" type="tel" autoComplete="off" placeholder="06 12 34 56 78" value={phone} onChange={(e) => setPhone(e.target.value)} /><span className={bad ? 'warn' : 'soft'}>{bad ? "Ce numéro de mobile n'est pas valide." : sms === 'test' ? 'Mode essai : aucun SMS ne part.' : 'Il sert à un seul SMS, puis il est effacé.'}</span></label> : <p className="soft sm">SMS affiché seulement. Pour en recevoir un vrai, activez les SMS sur le serveur.</p>}</form>
      <ul>{s.queue.map((q) => <li key={q.id}><div><b>{q.name}</b>, {people(q.size)}<div className="sm soft">{q.status === 'notified' ? `Table ${q.table} gardée${q.coming ? ', arrive' : ''}` : q.status === 'absent' ? 'Ne s\'est pas présenté' : wait?.get(q.id) ? `Table ${wait.get(q.id)!.table} dans environ ${span(Math.max(60, wait.get(q.id)!.seconds))}` : 'Aucune table assez grande'}{q.sms === 'sent' ? ' · vrai SMS envoyé' : q.sms === 'failed' ? ' · SMS non envoyé' : ''}</div></div><button className="ghost" onClick={() => act({ type: 'queueRemove', party: q.id })}>Retirer</button></li>)}</ul></div>
    <div className="cell" aria-live="polite"><b className="sm">Téléphone du client</b>{s.messages.slice(0, 2).map((m) => { const q = s.queue.find((x) => x.name === m.to && x.status === 'notified'); return <div key={m.at + m.to} className="sms"><span className="sm">SMS pour {m.to}, {clock(m.at)}</span>{m.text}{q && (q.coming ? <b>« J'arrive » envoyé</b> : <button onClick={() => act({ type: 'coming', code: q.code })}>J'arrive</button>)}</div>; })}{!s.messages.length && <p className="sm">Ajoutez un groupe quand la salle est pleine. Son SMS arrive ici dès que la caméra voit une table libre et propre.</p>}</div>
    <div className="pan"><div className="row"><h2 style={{ flex: 1 }}>Tables</h2><button aria-pressed={adding} onClick={() => setAdding(!adding)}>{adding ? 'Annuler' : 'Ajouter'}</button></div>{adding && <p className="sm">Tracez un rectangle sur la table manquante.</p>}<div className="chips">{s.tables.map((t) => <button key={t.id} onClick={() => { if (fencing == null) setPick({ table: t.id }); }}><span className="dot" style={{ background: `var(--${t.status})` }} />{tableLabel(s, t)}</button>)}{!s.tables.length && <p>Aucune table trouvée. Ajoutez-les à la main.</p>}</div></div>
    <div className="pan"><h2>Journal</h2><ul className="log">{s.log.slice(0, 12).map((x, i) => <li key={s.log.length - i}><div><span className="num soft">{clock(x.at)}</span> {x.text}</div></li>)}{!s.log.length && <li>Le service commence.</li>}</ul></div>
  </div>}</div>;
}
