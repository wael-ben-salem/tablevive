/* Page hébergée sur claude.ai : base partagée entre les appareils du même compte. Absente partout ailleurs. */
export interface Snap { id: string; exists: boolean; data(): Record<string, unknown> | undefined; metadata: { fromCache: boolean } }
export interface Db {
  doc(p: string): { get(): Promise<Snap>; set(v: object): Promise<void>; delete(): Promise<void>; onSnapshot(f: (s: Snap) => void, e?: (e: { code: string }) => void): () => void };
  collection(p: string): { add(v: object): Promise<unknown>; onSnapshot(f: (s: { docs: Snap[]; metadata: { fromCache: boolean } }) => void, e?: () => void): () => void };
}
interface Hot { snapshot(f: () => unknown): void; ready?(f: (d: unknown) => void): void; data?: unknown }
declare global { interface Window { claude?: { use?(n: string): Promise<unknown>; hot?: Hot } } }
export const onClaude = () => typeof window.claude?.use === 'function';
export async function openDb(): Promise<Db | null> { try { return ((await window.claude?.use?.('db')) as Db) ?? null; } catch { return null; } }
