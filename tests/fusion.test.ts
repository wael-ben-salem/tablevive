import { describe, expect, it } from 'vitest';
import { Engine, newState } from '../src/domain/engine';
import { FRESH, Fusion, SILENT, merge } from '../src/domain/fusion';

const A = { id: 'a', name: 'Bar' }, B = { id: 'b', name: 'Fenêtre' }, r = (id: number, guests: number, more = {}) => ({ id, guests, plates: 0, confidence: 0.9, ...more });
describe('plusieurs caméras', () => {
  it('ajoute les tables de chaque caméra', () => { const f = new Fusion(); expect(f.push(A, [r(1, 2)], 0).map((x) => x.id)).toEqual([1]); expect(f.push(B, [r(5, 0)], 1000).map((x) => x.id)).toEqual([5]); expect(f.list(1000).map((c) => [c.name, c.tables])).toEqual([['Bar', [1]], ['Fenêtre', [5]]]); });
  it('ne compte qu\'une fois une table vue par deux caméras, et garde le client que l\'une ne voit pas', () => {
    const f = new Fusion(), e = new Engine(newState(undefined, { demo: false })); let sent = 0;
    for (let t = 0; t < 40_000; t += 5000) for (const [c, n] of [[A, 0], [B, 2]] as const) { const list = f.push(c, [r(2, n)], t + (c === B ? 2000 : 0)); sent += list.length; e.dispatch({ type: 'detect', tables: list }); }
    expect(sent).toBe(8); expect(e.state.tables.find((t) => t.id === 2)).toMatchObject({ status: 'busy', guests: 2 });
  });
  it("prend le relais quand l'autre caméra s'arrête ou ne voit plus la table", () => { const f = new Fusion(); f.push(A, [r(2, 2)], 0); expect(f.push(B, [r(2, 0)], 1000)).toEqual([]); expect(f.push(B, [r(2, 0)], FRESH + 1)).toMatchObject([{ id: 2, guests: 0 }]); f.push(A, [r(2, 2)], 20_000); f.push({ ...A, bye: true }, [], 21_000); expect(f.push(B, [r(2, 0)], 22_000)).toMatchObject([{ guests: 0 }]); });
  it('écarte une lecture hésitante et réunit vaisselle et objets', () => { expect(merge([r(1, 4, { confidence: 0.3 }), r(1, 2)]).guests).toBe(2); expect(merge([r(1, 0, { plates: 3, left: ['sac'] }), r(1, 0)])).toMatchObject({ guests: 0, plates: 3, left: ['sac'] }); expect(merge([r(1, 4, { confidence: 0.3 })]).confidence).toBe(0.3); });
  it('signale une fois une caméra muette, pas une caméra arrêtée exprès', () => { const f = new Fusion(); f.push(A, [r(1, 0)], 0); f.push(B, [r(2, 0)], 0); f.push({ ...B, bye: true }, [], 1); expect(f.silent(SILENT + 1).map((c) => c.name)).toEqual(['Bar']); expect(f.silent(SILENT + 9)).toEqual([]); f.push(A, [r(1, 0)], SILENT + 10); expect(f.silent(3 * SILENT).length).toBe(1); });
  it('accepte une caméra sans nom et un envoi abîmé', () => { const f = new Fusion(); expect(f.push(undefined, [r(1, 2)], 0)).toMatchObject([{ id: 1, guests: 2 }]); expect(f.push({ id: 5, name: {} }, [null, { id: 'x' }] as never, 1)).toEqual([]); });
});
