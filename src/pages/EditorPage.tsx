import { lazy, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { cameraSees, problems } from '../domain/checks';
import { cleanLayout, TEMPLATES, type Layout } from '../domain/layout';
import { dispatch, toast, useRestaurant } from '../store/restaurant';
import { addItem, addTable, checkpoint, change, duplicate, edit, moveTo, open, redo, remove, replace, resize, rotate, select, setTop, target, undo, useEditor } from '../store/editor';
import Stage from '../ui/Stage';

const EditorScene = lazy(() => import('../scene/EditorScene'));
const ITEM = { mur: 'Mur', bar: 'Bar', plante: 'Plante' };
function Range({ id, label, value, min, max, step = 0.5, unit = 'm', set }: { id: string; label: string; value: number; min: number; max: number; step?: number; unit?: string; set: (l: Layout, v: number) => void }) {
  return <label htmlFor={id}><span>{label} : {value.toLocaleString('fr-FR')} {unit}</span><input id={id} type="range" min={min} max={max} step={step} value={value} onPointerDown={checkpoint} onKeyDown={(e) => { if (e.key.startsWith('Arrow') && !e.repeat) checkpoint(); }} onChange={(e) => change((l) => set(l, Number(e.target.value)))} /></label>;
}
export default function EditorPage() {
  const current = useRestaurant((s) => s.state.layout), busy = useRestaurant((s) => s.state.tables.some((t) => t.status !== 'free')), { draft: l, past, future, pick, top } = useEditor(), [io, setIo] = useState<string | null>(null);
  const key = JSON.stringify(current); useEffect(() => { open(JSON.parse(key) as Layout); }, [key]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return; const p = useEditor.getState().pick, k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); } else if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); }
      else if (!p || e.ctrlKey || e.metaKey) return; else if (k === 'delete' || k === 'backspace') { e.preventDefault(); remove(); } else if (k === 'r') rotate(e.shiftKey ? -45 : 45); else if (k === 'escape') select(null);
      else { const d = { arrowleft: [-0.25, 0], arrowright: [0.25, 0], arrowup: [0, -0.25], arrowdown: [0, 0.25] }[k]; if (!d) return; e.preventDefault(); edit((n) => { const o = target(n, p); if (o) moveTo(n, p, o.x + d[0], o.z + d[1]); }); }
    };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, []);
  const calm = useDeferredValue(l), issues = useMemo(() => (calm ? problems(calm) : []), [calm]), bad = useMemo(() => new Set(issues.flatMap((p) => (p.table ? [p.table] : []))), [issues]), seen = useMemo(() => new Set(calm?.tables.filter((t) => cameraSees(calm, t)).map((t) => t.id)), [calm]);
  if (!l) return null;
  const o = target(l, pick), table = pick?.type === 'table' ? l.tables.find((t) => t.id === pick.id) : undefined, item = pick?.type === 'item' ? l.items.find((t) => t.id === pick.id) : undefined, hidden = l.tables.filter((t) => !seen.has(t.id)).map((t) => t.id), seats = l.tables.reduce((a, t) => a + t.seats, 0);
  const start = (empty: boolean) => { dispatch({ type: 'layout', layout: l, empty }); useEditor.setState({ past: [], future: [], pick: null }); toast(empty ? 'Service ouvert : les premiers clients arrivent.' : 'Plan mis à jour, les clients restent à table.'); location.hash = 'salle'; };
  return <div className="edit"><div>
    <div className="bar"><div className="pal"><button onClick={() => addTable(2, 'carree')}>Table 2</button><button onClick={() => addTable(4, 'carree')}>Table 4</button><button onClick={() => addTable(6, 'carree')}>Table 6</button><button onClick={() => addTable(4, 'ronde')}>Table ronde</button><button onClick={() => addItem('mur')}>Mur</button><button onClick={() => addItem('bar')}>Bar</button><button onClick={() => addItem('plante')}>Plante</button></div></div>
    <Stage fallback={<p className="fallback">L'éditeur a besoin de la 3D, que cet appareil ne sait pas afficher.</p>}><EditorScene l={l} bad={bad} seen={seen} /></Stage>
    <div className="bar" style={{ marginTop: 12 }}><button className="ghost" disabled={!past.length} onClick={undo}>Annuler</button><button className="ghost" disabled={!future.length} onClick={redo}>Rétablir</button><button className="ghost" aria-pressed={top} onClick={() => setTop(!top)}>{top ? 'Vue en biais' : 'Vue de dessus'}</button></div>
    <p className="soft sm">Glissez un objet pour le déplacer, l'entrée et la caméra aussi. Touches : R pour tourner, flèches pour ajuster, Suppr pour retirer.</p>
  </div><div className="side">
    <div className="pan">{table ? <h2>Table {table.id}</h2> : item ? <h2>{ITEM[item.kind]}</h2> : pick?.type === 'camera' ? <h2>Caméra</h2> : pick?.type === 'door' ? <h2>Entrée</h2> : <h2>Votre restaurant</h2>}
      {!pick && <><label>Nom<input id="plan-name" value={l.name} maxLength={40} onFocus={checkpoint} onChange={(e) => change((n) => { n.name = e.target.value; })} /></label><Range id="plan-w" label="Largeur" value={l.w} min={5} max={30} set={(n, v) => resize(n, v, n.d)} /><Range id="plan-d" label="Profondeur" value={l.d} min={5} max={30} set={(n, v) => resize(n, n.w, v)} /><p className="soft sm">{l.tables.length} tables, {seats} places.</p><label>Partir d'un modèle<select id="plan-model" value="" onChange={(e) => { const t = TEMPLATES[e.target.value]; if (t) replace(t); }}><option value="">Choisir…</option><option value="bistrot">Bistrot, 12 tables</option><option value="deuxSalles">Deux salles, 10 tables</option><option value="vide">Salle vide</option></select></label></>}
      {table && <div className="f2"><label>Places<select id="t-seats" value={table.seats} onChange={(e) => edit((n) => { n.tables.find((t) => t.id === table.id)!.seats = Number(e.target.value); })}>{[2, 4, 6, 8].map((v) => <option key={v}>{v}</option>)}</select></label><label>Forme<select id="t-shape" value={table.shape} onChange={(e) => edit((n) => { n.tables.find((t) => t.id === table.id)!.shape = e.target.value as 'carree' | 'ronde'; })}><option value="carree">Droite</option><option value="ronde">Ronde</option></select></label></div>}
      {item && item.kind !== 'plante' && <Range id="i-len" label="Longueur" value={item.len} min={1} max={20} set={(n, v) => { n.items.find((t) => t.id === item.id)!.len = v; }} />}
      {pick?.type === 'camera' && <><Range id="c-h" label="Hauteur" value={l.camera.h} min={2} max={5} step={0.1} set={(n, v) => { n.camera.h = v; }} /><Range id="c-rot" label="Direction" value={l.camera.rot} min={0} max={360} step={5} unit="°" set={(n, v) => { n.camera.rot = v; }} /><Range id="c-tilt" label="Inclinaison" value={l.camera.tilt} min={5} max={90} step={1} unit="°" set={(n, v) => { n.camera.tilt = v; }} /></>}
      {pick?.type === 'door' && <p className="soft">Glissez l'entrée le long d'un mur, ou vers un autre côté de la salle.</p>}
      {o && pick?.type !== 'camera' && <div className="acts"><button onClick={() => rotate()}>Tourner</button><button onClick={duplicate}>Dupliquer</button><button className="ghost" onClick={remove}>Retirer</button></div>}
      {pick && <button className="ghost" onClick={() => select(null)}>Revenir à la salle</button>}</div>
    <div className="pan"><h2>Vérifications</h2>{issues.length ? <ul>{issues.slice(0, 5).map((p) => <li key={p.text} className="warn">{p.text}</li>)}</ul> : <p className="ok">Toutes les tables sont accessibles.</p>}{l.tables.length > 0 && <p>La caméra voit {seen.size} {seen.size > 1 ? 'tables' : 'table'} sur {l.tables.length}{hidden.length > 0 && <>. Hors champ : {hidden.join(', ')}</>}.</p>}</div>
    <div className="pan"><button className="go" disabled={!l.tables.length} onClick={() => start(true)}>Ouvrir le service</button>{busy && <button disabled={!l.tables.length} onClick={() => start(false)}>Appliquer sans vider la salle</button>}<p className="soft sm">« Ouvrir le service » part d'une salle vide : vous voyez entrer les premiers clients.</p></div>
    <div className="pan"><h3>Copier ou coller un plan</h3><textarea id="plan-json" aria-label="Plan au format texte" value={io ?? ''} placeholder="Collez ici un plan copié" onChange={(e) => setIo(e.target.value)} /><div className="acts"><button onClick={() => { const t = JSON.stringify(l); setIo(t); navigator.clipboard?.writeText(t).then(() => toast('Plan copié.'), () => toast('Sélectionnez le texte pour le copier.')); }}>Copier</button><button disabled={!io} onClick={() => { let n: Layout | null = null; try { n = cleanLayout(JSON.parse(io!)); } catch { /* signalé dessous */ } if (n) { replace(n); setIo(null); } else toast("Ce texte n'est pas un plan valide.", 'alert'); }}>Charger</button></div></div>
  </div></div>;
}
