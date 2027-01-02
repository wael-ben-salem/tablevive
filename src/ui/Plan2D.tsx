import { chairs, doorPoints, toWorld, topSize, type Layout } from '../domain/layout';
import type { State } from '../domain/types';
import { mmss, tableLabel, urgent } from './format';
/** Plan vu de dessus : plus lisible sur un petit écran, et disponible sans 3D. */
export default function Plan2D({ l, s, onPick, paint, detail }: { l: Layout; s: State; /** Places prises en rouge, clients et durée sous chaque table. */ detail?: boolean; onPick?: (id: number) => void; paint?: (id: number) => [color: string, label: string] | undefined }) {
  const d = doorPoints(l), deg = (r: number) => -r;
  return <svg className="plan" viewBox={`${-l.w / 2 - 0.5} ${-l.d / 2 - 0.5} ${l.w + 1} ${l.d + 1}`} preserveAspectRatio="xMidYMid meet">
    <rect x={-l.w / 2} y={-l.d / 2} width={l.w} height={l.d} fill="#174a55" stroke="#2f6e7b" strokeWidth=".15" />
    <circle cx={(d.inside.x + d.outside.x) / 2} cy={(d.inside.z + d.outside.z) / 2} r=".3" fill="#ffe584" /><text x={d.inside.x} y={d.inside.z + 0.13} fontSize=".4" fill="#ffe584">Entrée</text>
    {l.items.map((o) => <g key={o.id} transform={`translate(${o.x} ${o.z}) rotate(${deg(o.rot)})`}>{o.kind === 'plante' ? <circle r=".35" fill="#3c8a57" /> : <rect x={-o.len / 2} y={o.kind === 'bar' ? -0.35 : -0.08} width={o.len} height={o.kind === 'bar' ? 0.7 : 0.16} fill={o.kind === 'bar' ? '#a9744a' : '#8fb9bd'} />}</g>)}
    {l.tables.map((t) => { const x = s.tables.find((u) => u.id === t.id); if (!x) return null; const { hw, hd } = topSize(t), past = paint?.(t.id), fill = past?.[0] ?? `var(--${x.status})`, [n, ...rest] = past ? [`T${t.id}`, past[1]] : detail && x.status === 'busy' ? [`T${t.id}`, `${x.guests}/${x.seats} · ${mmss(s.now - x.since)}`] : tableLabel(s, x).split(' ');
      return <g key={t.id} role={onPick && "button"} tabIndex={onPick && 0} aria-label={`Table ${t.id}, ${t.seats} places, ${rest.join(' ')}`} onClick={() => onPick?.(t.id)} onKeyDown={(e) => { if (onPick && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onPick(t.id); } }}>
        {chairs(t).map((c, i) => <circle key={i} cx={c.x} cy={c.z} r=".2" fill={!paint && i < x.guests && x.status === 'busy' ? (detail ? 'var(--busy)' : '#effaf7') : '#3b6b76'} stroke={detail && i < x.guests && x.status === 'busy' ? '#effaf7' : 'none'} strokeWidth=".05" />)}
        <g transform={`translate(${t.x} ${t.z}) rotate(${deg(t.rot)})`}>{t.shape === 'ronde' ? <circle className="top" r={hw} fill={fill} /> : <rect className="top" x={-hw} y={-hd} width={hw * 2} height={hd * 2} rx=".12" fill={fill} />}</g>
        <text x={t.x} y={t.z + 0.15} fontSize=".42" fill="#08242b">{n}</text><text x={t.x} y={toWorld({ x: t.x, z: t.z, rot: 0 }, 0, 0).z + Math.max(hd, t.shape === 'ronde' ? hw : 0) + 1.02} fontSize=".38" fill={!paint && urgent(s, x) ? '#ffc9cc' : '#effaf7'}>{rest.join(' ')}</text></g>; })}
  </svg>;
}
