import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { Counter, EVERY, Finder, fromInstall, parseInstall, toInstall, type Zone } from './room';
import { PERSON, type Box, type Det } from './vision';
import { newCode } from '../domain/engine';
import type { TableStatus } from '../domain/types';

interface Known { id: number; seats: number; status: TableStatus; guests: number; held: number | null; check: boolean }
type Step = 'idle' | 'install' | 'service';
interface Camera { id: string; name: string; tables: number[]; ok: boolean }
const KEY = { token: 'tablevive/camera-jeton', install: 'tablevive/camera-tables' };
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* gardé en mémoire seulement */ } } };
const people = (n: number) => `${n} client${n > 1 ? 's' : ''}`, letter = (key: number) => 'Zone ' + key;
const COLOR: Record<TableStatus, string> = { free: '#3fdc96', busy: '#ff6b73', dirty: '#ffab45' };
const status = (t: Known) => (t.check ? 'à vérifier' : t.status === 'busy' ? people(t.guests) : t.status === 'dirty' ? 'à débarrasser' : t.held ? `gardée pour ${t.held} pers.` : 'libre');

/* Un seul détecteur et une seule source par onglet : ils vivent hors de React. */
const video = document.createElement('video'); video.muted = true; video.playsInline = true; video.loop = true;
const frame = document.createElement('canvas'), pixels = frame.getContext('2d', { willReadFrequently: true })!, tiny = document.createElement('canvas'), tinyCtx = tiny.getContext('2d')!;

export default function CameraPage() {
  const [token, setToken] = useState(store.get(KEY.token) ?? ''), [typed, setTyped] = useState(''), [tables, setTables] = useState<Known[] | null>(null), [refused, setRefused] = useState(false);
  const [step, setStep] = useState<Step>('idle'), [zones, setZones] = useState<Zone[]>([]), [ready, setReady] = useState(false), [error, setError] = useState(''), [ms, setMs] = useState(0), [send, setSend] = useState(false), [link, setLink] = useState<'ok' | 'lost'>('ok'), [cams, setCams] = useState<MediaDeviceInfo[]>([]), [cam, setCam] = useState(''), [others, setOthers] = useState<Camera[]>([]), [me, setMe] = useState({ id: '', name: '' });
  const canvas = useRef<HTMLCanvasElement>(null), worker = useRef<Worker>(null), finder = useRef(new Finder()), counter = useRef<Counter | null>(null), run = useRef(0), sentAt = useRef(0), dets = useRef<Det[]>([]), drag = useRef<(Box & { x: number; y: number }) | null>(null), file = useRef(''), source = useRef('');
  /* Les retours du détecteur arrivent entre deux rendus : ils lisent toujours les dernières valeurs. */
  const now = useRef({ step, send, token, tables, me, others }); now.current = { step, send, token, tables, me, others };

  async function ask(path: string, t: string, body?: object): Promise<Response | null> {
    try { const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + t }, body: body && JSON.stringify(body) }); setLink(r.ok || r.status === 401 ? 'ok' : 'lost'); return r; } catch { setLink('lost'); return null; }
  }
  async function refresh(t = now.current.token) {
    const r = await ask('/api/tables', t); if (!r) return;
    if (r.status === 401) { setRefused(true); setTables(null); return; }
    if (r.ok) { const b = (await r.json()) as { tables: Known[]; cameras?: Camera[] }; setTables(b.tables); setOthers(b.cameras ?? []); setRefused(false); store.set(KEY.token, t); setToken(t); }
  }
  useEffect(() => { if (token) void refresh(token); }, []);
  useEffect(() => { if (!tables) return; const id = setInterval(() => void refresh(), 3000); return () => clearInterval(id); }, [!tables]);

  useEffect(() => {
    const w = (worker.current = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
    w.onerror = () => setError("Le détecteur n'a pas pu démarrer dans ce navigateur.");
    w.onmessage = (e: MessageEvent<{ type: 'ready' } | { type: 'error'; text: string } | { type: 'dets'; run: number; ms: number; dets: Det[] }>) => {
      const m = e.data;
      if (m.type === 'ready') return setReady(true);
      if (m.type === 'error') return setError(m.text);
      if (m.run !== run.current) return;
      dets.current = m.dets; setMs(m.ms);
      if (now.current.step === 'install') { finder.current.push(m.dets); setZones([...finder.current.zones]); }
      else if (counter.current) { counter.current.push(m.dets); const due = performance.now() - sentAt.current >= EVERY, list = due ? counter.current.read() : []; if (due) sentAt.current = performance.now(); if (list.length && now.current.send) void ask('/api/detections', now.current.token, { camera: now.current.me, tables: list }).then((r) => { if (r?.status === 401) { setRefused(true); setTables(null); } }); }
      paint(); setTimeout(look, 100);
    };
    return () => { run.current++; w.terminate(); stopSource(); };
  }, []);
  useEffect(paint, [zones, tables, step]);
  /* L'écran de l'ordinateur ne doit pas s'éteindre pendant le service. */
  useEffect(() => {
    if (step === 'idle' || !navigator.wakeLock) return; let lock: WakeLockSentinel | null = null, off = false;
    const take = () => { if (!document.hidden) navigator.wakeLock.request('screen').then((l) => { if (off) void l.release(); else lock = l; }, () => {}); };
    take(); document.addEventListener('visibilitychange', take); return () => { off = true; document.removeEventListener('visibilitychange', take); void lock?.release(); };
  }, [step === 'idle']);

  function look() {
    const id = run.current; if (!video.videoWidth || video.readyState < 2 || video.currentTime < 0.05) { setTimeout(() => { if (id === run.current) look(); }, 100); return; }
    pixels.drawImage(video, 0, 0, frame.width, frame.height); const im = pixels.getImageData(0, 0, frame.width, frame.height);
    worker.current?.postMessage({ run: id, px: im.data.buffer, w: frame.width, h: frame.height }, [im.data.buffer]);
  }
  /** Dessine l'image analysée, jamais le direct : ainsi le flou tombe toujours au bon endroit. */
  function paint() {
    const c = canvas.current, g = c?.getContext('2d'); if (!c || !g || now.current.step === 'idle') return;
    if (dets.current.length || ms) g.drawImage(frame, 0, 0);
    for (const d of dets.current) {
      if (d.c !== PERSON) continue; const w = d.x2 - d.x1, h = d.y2 - d.y1, hh = Math.min(h * 0.45, w * 0.95), x = Math.max(0, d.x1), y = Math.max(0, d.y1 - hh * 0.1), W = Math.min(c.width - x, w), H = Math.min(c.height - y, hh * 1.1);
      if (W > 2 && H > 2) { tiny.width = Math.max(2, Math.min(8, W >> 3)); tiny.height = Math.max(2, Math.min(6, H >> 3)); tinyCtx.drawImage(frame, x, y, W, H, 0, 0, tiny.width, tiny.height); g.drawImage(tiny, 0, 0, tiny.width, tiny.height, x, y, W, H); }
    }
    const fs = Math.max(14, c.width / 54); g.font = `700 ${fs}px Figtree,system-ui,sans-serif`; g.lineWidth = 3;
    for (const z of finder.current.zones) {
      if (now.current.step === 'service' && z.table == null) continue;
      const t = now.current.tables?.find((x) => x.id === z.table), col = now.current.step === 'service' && t ? (t.check ? '#ffe584' : COLOR[t.status]) : '#ffe584', text = now.current.step === 'service' && t ? `Table ${t.id} : ${status(t)}` : z.table != null ? `Table ${z.table}` : letter(z.key);
      g.strokeStyle = g.fillStyle = col; g.strokeRect(z.x1, z.y1, z.x2 - z.x1, z.y2 - z.y1); const w = g.measureText(text).width + 14, x = Math.max(0, Math.min(z.x1, c.width - w)), y = Math.max(fs * 1.5, z.y1); g.fillRect(x, y - fs * 1.5, w, fs * 1.5); g.fillStyle = '#08242b'; g.fillText(text, x + 7, y - fs * 0.4);
    }
    const r = drag.current; if (r) { g.setLineDash([8, 6]); g.strokeStyle = '#fff'; g.strokeRect(r.x1, r.y1, r.x2 - r.x1, r.y2 - r.y1); g.setLineDash([]); }
  }

  function stopSource() { (video.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop()); video.pause(); video.srcObject = null; video.removeAttribute('src'); video.load(); if (file.current) URL.revokeObjectURL(file.current); file.current = ''; }
  /** Chaque caméra garde son nom et ses tables. */
  const slot = (k: 'nom' | 'id') => `${KEY.install}/${source.current}/${k}`, zonesKey = () => `${KEY.install}/${source.current}`;
  function rename(name: string) { setMe((m) => ({ ...m, name })); store.set(slot('nom'), name); }
  function stop() { const m = now.current; if (m.step === 'service' && m.send && m.me.id) void ask('/api/detections', m.token, { camera: { ...m.me, bye: true }, tables: [] }); run.current++; stopSource(); dets.current = []; setMs(0); setStep('idle'); setZones([]); }
  async function open(from: File | string | null) {
    stop(); setError(''); const mine = run.current;
    try {
      if (from instanceof File) { file.current = URL.createObjectURL(from); source.current = `video/${from.name}/${from.size}`; video.src = file.current; }
      else {
        if (!navigator.mediaDevices) throw new Error("La caméra ne s'ouvre que sur l'ordinateur du serveur, à l'adresse http://localhost.");
        video.srcObject = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 1280 }, ...(from ? { deviceId: { exact: from } } : { facingMode: 'environment' }) } });
        setCams((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput')); source.current = (video.srcObject as MediaStream).getVideoTracks()[0]?.getSettings().deviceId ?? ''; setCam(source.current);
      }
      await video.play(); if (mine !== run.current) return;
    } catch (e) { stop(); const n = (e as Error).name; setError(n === 'NotAllowedError' ? 'Autorisez la caméra dans le navigateur, puis réessayez.' : n === 'NotFoundError' ? 'Aucune caméra trouvée sur cet appareil.' : n === 'NotSupportedError' ? 'Ce navigateur ne sait pas lire cette vidéo.' : (e as Error).message); return; }
    const k = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight)); frame.width = Math.round(video.videoWidth * k); frame.height = Math.round(video.videoHeight * k);
    const c = canvas.current!; c.width = frame.width; c.height = frame.height;
    /* Une vidéo d'essai ne doit pas modifier le vrai service sans accord, ni reprendre les tables de la caméra. */
    const live = !(from instanceof File), saved = parseInstall(store.get(zonesKey())) ?? (live ? parseInstall(store.get(KEY.install)) : null); setSend(live); if (live) store.set(KEY.install, 'null');
    const id = store.get(slot('id')) ?? newCode(), taken = now.current.others.filter((o) => o.id !== id).map((o) => o.name); let n = 1; while (taken.includes(`Caméra ${n}`)) n++;
    const who = { id, name: store.get(slot('nom')) ?? `Caméra ${n}` }; store.set(slot('id'), id); setMe(who); now.current.me = who; if (saved) store.set(zonesKey(), JSON.stringify(saved));
    if (saved) { finder.current = new Finder(fromInstall(saved, frame.width, frame.height)); counter.current = new Counter(finder.current.zones); go('service'); } else { finder.current = new Finder(); go('install'); }
    setZones(finder.current.zones); look();
  }
  function go(s: Step) { now.current.step = s; setStep(s); }
  function confirm() {
    counter.current = new Counter(finder.current.zones);
    store.set(zonesKey(), JSON.stringify(toInstall(finder.current.zones, frame.width, frame.height))); setZones(finder.current.zones); go('service');
  }
  const edit = (f: (x: Finder) => void) => { f(finder.current); setZones([...finder.current.zones]); };
  const at = (e: PointerEvent<HTMLCanvasElement>) => { const c = e.currentTarget, r = c.getBoundingClientRect(), k = Math.min(r.width / c.width, r.height / c.height); return { x: (e.clientX - r.left - (r.width - c.width * k) / 2) / k, y: (e.clientY - r.top - (r.height - c.height * k) / 2) / k }; };
  const used = zones.flatMap((z) => (z.table == null ? [] : [z.table])), twice = used.find((t, i) => used.indexOf(t) !== i), team = others.filter((o) => o.id !== me.id), by = (id: number) => team.find((o) => o.ok && o.tables.includes(id))?.name, blind = (tables ?? []).filter((t) => !used.includes(t.id) && !by(t.id)).map((t) => t.id), gone = tables ? used.filter((t) => !tables.some((k) => k.id === t)) : [];

  if (!tables) return <main className="w solo"><form className="pan" onSubmit={(e: FormEvent) => { e.preventDefault(); void refresh(typed.trim()); }}><h1>Caméra de salle</h1><p className="soft">Le jeton de la caméra s'affiche au démarrage du serveur TableVive.</p>
    <label>Jeton de la caméra<input id="camera-token" type="password" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} /></label>{refused && <p className="warn">Ce jeton n'est pas le bon.</p>}{link === 'lost' && <p className="warn">Le serveur TableVive ne répond pas.</p>}<div className="acts"><button className="go">Relier la caméra</button></div></form></main>;

  return <><header><div className="w"><div className="t"><h1>Caméra de salle</h1><p className="soft sm">{link === 'lost' ? <span className="warn">Le serveur TableVive ne répond plus, nouvel essai en cours…</span> : "Les images restent sur cet ordinateur. Seul le nombre de clients par table part vers TableVive."}</p></div></div></header>
    <main className="w cam"><section>
      <canvas ref={canvas} width={960} height={540} className={step === 'install' ? 'draw' : ''} aria-label="Image analysée, avec les tables"
        onPointerDown={(e) => { if (step !== 'install') return; e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); drag.current = { ...p, x1: p.x, y1: p.y, x2: p.x, y2: p.y }; }}
        onPointerMove={(e) => { const d = drag.current; if (!d) return; const p = at(e); Object.assign(d, { x1: Math.min(p.x, d.x), x2: Math.max(p.x, d.x), y1: Math.min(p.y, d.y), y2: Math.max(p.y, d.y) }); paint(); }}
        onPointerUp={() => { const d = drag.current; drag.current = null; if (d && d.x2 - d.x1 > 20 && d.y2 - d.y1 > 15) edit((f) => f.add(d, true)); else paint(); }} onPointerCancel={() => { drag.current = null; paint(); }} />
      <div className="row"><button className="go" onClick={() => void open(null)}>Ouvrir la caméra</button>{cams.length > 1 && step !== 'idle' && !file.current && <select id="cam-choice" aria-label="Choisir la caméra" style={{ width: 'auto' }} value={cam} onChange={(e) => void open(e.target.value)}>{cams.map((c, i) => <option key={c.deviceId} value={c.deviceId}>{c.label || `Caméra ${i + 1}`}</option>)}</select>}<label className="file">Essayer avec une vidéo<input type="file" accept="video/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) void open(f); e.target.value = ''; }} /></label>{step !== 'idle' && <button className="ghost" onClick={stop}>Arrêter</button>}<button className="ghost" onClick={() => window.open('/camera.html', '_blank', 'width=1100,height=760')}>Ajouter une caméra</button></div>
      <p className={error ? 'warn' : 'soft sm'} role="status">{error || (!ready ? 'Chargement du détecteur…' : step === 'idle' ? 'Détecteur prêt.' : ms ? `Une analyse toutes les ${(ms / 1000 + 0.1).toFixed(1).replace('.', ',')} s. Gardez cette fenêtre visible.` : 'Première analyse…')}</p>
    </section>
    <div className="side">{step !== 'idle' && <div className="pan"><label>Nom de cette caméra<input id="cam-name" maxLength={30} value={me.name} onChange={(e) => rename(e.target.value)} /></label></div>}
      {(team.length > 0 || (step === 'service' && blind.length > 0)) && <div className="pan" id="cameras"><h2>Toute la salle</h2><ul>{team.map((o) => <li key={o.id}><div className="row"><h3>{o.name}</h3><span className={o.ok ? '' : 'warn'}>{o.ok ? `table${o.tables.length > 1 ? 's' : ''} ${o.tables.join(', ')}` : 'ne répond plus'}</span></div></li>)}</ul>{step === 'service' && <p className="soft sm">{blind.length ? `Aucune caméra ne suit ${blind.length > 1 ? 'les tables' : 'la table'} ${blind.join(', ')}.` : 'Toutes les tables du plan sont suivies.'} Une table vue par deux caméras n'est comptée qu'une fois.</p>}</div>}
      {step === 'idle' && <div className="pan"><h2>Installation</h2><p className="soft">Fixez la caméra en hauteur, face aux tables. Elle trouve les tables, puis vous indiquez leur numéro une seule fois.</p>{!tables.length && <p className="warn">Dessinez d'abord votre salle dans « Mon restaurant ».</p>}</div>}
      {step === 'install' && <div className="pan"><h2>Confirmer les tables</h2><p className="soft sm">Choisissez le numéro de chaque zone. S'il manque une table, tracez un rectangle dessus. Gardez les tables voisines sur « Ne pas suivre » : leurs clients ne seront pas comptés ailleurs. Retirez seulement ce qui n'est pas une table.</p>
        <ul>{zones.map((z) => { const t = tables.find((x) => x.id === z.table), n = finder.current.estimate(z.key); return <li key={z.key}><div className="row"><h3>{letter(z.key)}</h3><button className="ghost" onClick={() => edit((f) => f.remove(z.key))} aria-label={`Retirer ${letter(z.key)}`}>Retirer</button></div>
          <label>Numéro de table<select id={`zone-${z.key}`} value={z.table ?? ''} onChange={(e) => edit((f) => f.assign(z.key, e.target.value ? Number(e.target.value) : null))}><option value="">Ne pas suivre</option>{tables.map((x) => <option key={x.id} value={x.id}>Table {x.id} ({x.seats} places){by(x.id) ? `, suivie aussi par ${by(x.id)}` : ''}</option>)}</select></label>
          <p className={t && t.seats !== n ? 'warn sm' : 'soft sm'}>{t && t.seats !== n ? `La caméra estime ${n} places, votre plan en indique ${t.seats}. Le plan fait foi : corrigez-le dans « Mon restaurant » s'il est faux.` : `Environ ${n} places vues par la caméra.`}</p></li>; })}</ul>
        {!zones.length && <p>Recherche des tables…</p>}{twice != null && <p className="warn">La table {twice} est choisie deux fois.</p>}<div className="acts"><button className="go" disabled={!used.length || twice != null} onClick={confirm}>Confirmer et commencer</button></div></div>}
      {step === 'service' && <div className="pan"><h2>Tables suivies</h2><ul>{zones.filter((z) => z.table != null).map((z) => { const t = tables.find((x) => x.id === z.table); return <li key={z.key}><div className="row"><h3>Table {z.table}</h3><span>{t ? status(t) : 'absente du plan'}</span></div></li>; })}</ul>
        <label className="check"><input type="checkbox" checked={send} onChange={(e) => setSend(e.target.checked)} /> Envoyer à TableVive</label>{!send && <p className="warn sm">Rien n'est envoyé. Une vidéo d'essai modifierait le service en cours.</p>}{gone.length > 0 && <p className="warn sm">Le plan a changé : refaites l'installation.</p>}
        <div className="acts"><button className="ghost" onClick={() => go('install')}>Revoir l'installation</button></div></div>}</div></main></>;
}
