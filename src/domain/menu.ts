/* La carte du restaurant. Les prix sont en centimes, pour que les totaux tombent juste. */

/** Les 14 allergènes à signaler par écrit : règlement (UE) n° 1169/2011, annexe II. */
export const ALLERGENS = { gluten: 'gluten', crustaces: 'crustacés', oeufs: 'œufs', poissons: 'poissons', arachides: 'arachides', soja: 'soja', lait: 'lait', noix: 'fruits à coque', celeri: 'céleri', moutarde: 'moutarde', sesame: 'sésame', sulfites: 'sulfites', lupin: 'lupin', mollusques: 'mollusques' } as const;
export type Allergen = keyof typeof ALLERGENS;
export const CATEGORIES = ['Entrées', 'Plats', 'Desserts', 'Boissons'];

export interface Dish {
  id: number; cat: string; name: string; text: string; price: number;
  /** `null` : pas encore renseigné. Le plat reste alors invisible pour les clients. */
  allergens: Allergen[] | null;
  /** Pays d'origine de la viande, obligatoire en France pour bœuf, porc, mouton et volaille. */
  origin: string;
  alcohol: boolean;
  /** Préparé au bar, pas en cuisine. */
  bar: boolean;
  soldOut: boolean;
}
export interface Menu { open: boolean; dishes: Dish[];
  /** Change à chaque modification : le serveur n'envoie la carte que si elle est nouvelle. */
  rev: number }

const text = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
/** Rend sûr un plat venu d'un formulaire, du réseau ou du stockage. `null` s'il n'a pas de nom ou de prix lisible. */
export function cleanDish(raw: unknown): Dish | null {
  const r = raw as Partial<Dish> | null; if (!r || typeof r !== 'object') return null;
  const name = text(r.name, 60), price = Math.round(Number(r.price)), id = Math.round(Number(r.id));
  if (!name || !(price >= 0 && price <= 1e6)) return null;
  return { id: id > 0 && id < 1e6 ? id : 0, cat: text(r.cat, 30) || 'Plats', name, text: text(r.text, 200), price, allergens: Array.isArray(r.allergens) ? (Object.keys(ALLERGENS) as Allergen[]).filter((a) => r.allergens!.includes(a)) : null, origin: text(r.origin, 60), alcohol: !!r.alcohol, bar: !!r.bar, soldOut: !!r.soldOut };
}
export function cleanMenu(raw: unknown): Menu | null {
  const r = raw as Partial<Menu> | null; if (!r || typeof r !== 'object' || !Array.isArray(r.dishes)) return null;
  const seen = new Set<number>(), dishes = r.dishes.slice(0, MAX_DISHES).flatMap((x) => { const d = cleanDish(x); if (!d) return []; while (!d.id || seen.has(d.id)) d.id++; seen.add(d.id); return [d]; });
  return { open: !!r.open, dishes, rev: Math.round(Number(r.rev)) || 1 };
}
/** « 14,50 », « 14.5 » ou « 14 » donnent 1450 centimes. */
export function parsePrice(v: string): number | null { const t = v.replace(/[\s\u00a0€]/g, '').replace(',', '.'); return /^\d{1,4}(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : null; }
export const MAX_DISHES = 200;
export const visible = (m: Menu) => m.dishes.filter((d) => d.allergens != null);
/** Regroupe par rubrique, les rubriques habituelles d'abord. */
export function byCategory(dishes: Dish[]): [string, Dish[]][] {
  const cats = [...new Set(dishes.map((d) => d.cat))], rank = (c: string) => { const i = CATEGORIES.indexOf(c); return i < 0 ? 2.5 : i; };
  return cats.sort((a, b) => rank(a) - rank(b)).map((c) => [c, dishes.filter((d) => d.cat === c)]);
}
export const allergenText = (d: Dish) => d.allergens == null ? 'Allergènes à renseigner' : d.allergens.length ? `Allergènes : ${d.allergens.map((a) => ALLERGENS[a]).join(', ')}` : 'Aucun des 14 allergènes à signaler';

const d = (id: number, cat: string, name: string, price: number, text: string, allergens: Allergen[], more: Partial<Dish> = {}): Dish => ({ id, cat, name, text, price, allergens, origin: '', alcohol: false, bar: cat === 'Boissons', soldOut: false, ...more });
/** Carte d'exemple, pour la démonstration seulement. */
export const sampleMenu = (): Menu => ({ open: true, rev: 1, dishes: [
  d(1, 'Entrées', "Soupe à l'oignon", 850, 'Croûtons, emmental gratiné', ['gluten', 'lait', 'celeri']),
  d(2, 'Entrées', 'Œufs mayonnaise', 650, 'Œufs durs, mayonnaise à la moutarde', ['oeufs', 'moutarde']),
  d(3, 'Entrées', 'Salade de lentilles', 750, 'Lentilles, échalotes, vinaigrette', ['moutarde', 'sulfites']),
  d(4, 'Plats', 'Entrecôte frites', 2400, '250 g, beurre aux herbes', ['lait'], { origin: 'France' }),
  d(5, 'Plats', 'Poulet rôti', 1750, 'Jus au thym, purée de pommes de terre', ['lait', 'celeri'], { origin: 'France' }),
  d(6, 'Plats', 'Dos de cabillaud', 1950, 'Riz, sauce au beurre blanc', ['poissons', 'lait', 'sulfites']),
  d(7, 'Plats', 'Risotto aux champignons', 1600, 'Parmesan, champignons de saison', ['lait', 'sulfites', 'celeri']),
  d(8, 'Desserts', 'Crème brûlée', 750, 'Vanille', ['oeufs', 'lait']),
  d(9, 'Desserts', 'Mousse au chocolat', 700, 'Chocolat noir', ['oeufs', 'lait', 'soja']),
  d(10, 'Desserts', 'Salade de fruits', 650, 'Fruits de saison', []),
  d(11, 'Boissons', 'Eau minérale', 450, '50 cl', []),
  d(12, 'Boissons', 'Jus de pomme', 420, '25 cl', []),
  d(13, 'Boissons', 'Verre de vin rouge', 600, '12 cl', ['sulfites'], { alcohol: true }),
  d(14, 'Boissons', 'Café', 250, '5 cl', []),
] });
