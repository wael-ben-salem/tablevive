/* Mesures de service tirées de la vidéo, table par table. Aucune mesure par serveur : surveiller chaque salarié n'est pas le but. */
import type { Zone } from './room';
import type { Look, Roles } from './track';
import { overlap } from './vision';

/** Secondes à l'écran. Une absence courte ou quelqu'un qui passe ne change pas l'état d'une table. */
const SIT = 3, GONE = 6, PASS = 1, APART = 3;
/** Une installation. Les temps sont en secondes de la vidéo. */
export interface Stay {
  from: number; to: number; guests: number;
  /** Attente avant le premier passage, ou `null`. */
  first: number | null;
  /** Passages d'un serveur sûr, puis estimé. */
  sure: number; maybe: number;
  /** Déjà à table au début, ou encore à table à la fin : la durée réelle est plus longue. */
  early: boolean; late: boolean;
}
export interface TableReport { id: number; stays: Stay[]; busy: number; visits: number; maybe: number; stay: number | null; wait: number | null; open: boolean }

const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;

/** `step` : secondes à l'écran entre deux images. `slow` : secondes de vidéo pour une seconde à l'écran. */
export function measure(frames: Look[], zones: Zone[], known: Roles, step: number, slow: number): TableReport[] {
  const { roles, at } = known.replay(frames, zones), kinds = frames.map((f) => f.people.map((p) => roles.of(p))), end = frames.length, need = (s: number) => Math.max(1, Math.round(s / step)), time = (k: number) => k * step * slow;
  return zones.flatMap((z, i) => {
    if (z.table == null) return [];
    const stays: { a: number; b: number; n: number[] }[] = [], passes: { a: number; b: number; sure: boolean }[] = []; let cur: { a: number; b: number; n: number[]; seen: number; off: number } | null = null, pass: { a: number; b: number; n: number; sure: boolean } | null = null;
    const close = () => { if (cur && cur.seen >= need(SIT)) stays.push({ a: cur.a, b: cur.b, n: cur.n }); cur = null; }, done = () => { if (pass && pass.n >= need(PASS)) passes.push(pass); pass = null; };
    for (let k = 0; k < end; k++) {
      const f = frames[k], here = f.people.map((_, j) => j).filter((j) => at[k][j] === i), guests = here.filter((j) => kinds[k][j].kind !== 'serveur').length, staff = here.filter((j) => kinds[k][j].kind === 'serveur');
      const masked = !guests && f.people.some((p, j) => at[k][j] !== i && overlap(p, z) > 0.7 * (z.x2 - z.x1) * (z.y2 - z.y1));
      if (guests) { cur ??= { a: k, b: k, n: [], seen: 0, off: 0 }; cur.b = k; cur.n.push(guests); cur.seen++; cur.off = 0; }
      /* Table cachée par un passant : on ne sait pas, donc on ne conclut rien. */
      else if (cur && !masked && ++cur.off >= need(cur.seen >= need(SIT) ? GONE : PASS * 2)) close();
      if (staff.length) { if (pass && k - pass.b > need(APART)) done(); pass ??= { a: k, b: k, n: 0, sure: false }; pass.b = k; pass.n++; if (staff.some((j) => kinds[k][j].sure)) pass.sure = true; } else if (pass && k - pass.b > need(APART)) done();
    }
    const last = cur as { b: number } | null, late = last != null && end - 1 - last.b < need(GONE); close(); done();
    const list = stays.map((s, n): Stay => { const mine = passes.filter((p) => p.b >= s.a && p.a <= s.b), open = late && n === stays.length - 1; return { from: time(s.a), to: time(s.b + 1), guests: median(s.n), first: mine.length ? Math.max(0, time(mine[0].a - s.a)) : null, sure: mine.filter((p) => p.sure).length, maybe: mine.filter((p) => !p.sure).length, early: s.a === 0, late: open }; });
    return [{ id: z.table, stays: list, busy: list.reduce((s, x) => s + x.to - x.from, 0), visits: list.reduce((s, x) => s + x.sure, 0), maybe: list.reduce((s, x) => s + x.maybe, 0), stay: mean(list.map((x) => x.to - x.from)), wait: mean(list.flatMap((x) => (x.first == null || x.early ? [] : [x.first]))), open: list.some((x) => x.early || x.late) }];
  });
}

/** Tableau lisible par Excel en français : point-virgule, virgule décimale. */
export function toCsv(list: TableReport[]): string {
  const n = (v: number | null) => (v == null ? '' : v.toFixed(1).replace('.', ','));
  return '\ufeff' + [['Table', 'Arrivée (s)', 'Départ (s)', 'Durée à table (s)', 'Durée complète', 'Clients', 'Attente avant le premier passage (s)', 'Passages sûrs', 'Passages estimés'], ...list.flatMap((t) => t.stays.map((s) => [t.id, n(s.from), n(s.to), n(s.to - s.from), s.early || s.late ? 'non' : 'oui', s.guests, s.early ? '' : n(s.first), s.sure, s.maybe]))].map((r) => r.join(';')).join('\r\n') + '\r\n';
}
