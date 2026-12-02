// Indian dishes from the Katori dataset (public/data/katori.json, CC BY 4.0, built by scripts-katori.cjs): search by
// name, other names and family; each dish has a home / restaurant / dhaba version with its own unit and values.
// Pure (no store, no network) so it can be tested; lib/indianFoods.ts loads the file.
import type { Food } from './types';

export type Prep = 'home' | 'restaurant' | 'dhaba';
export const PREPS: Prep[] = ['home', 'restaurant', 'dhaba'];
export const PREP_LABEL: Record<Prep, string> = { home: 'Home', restaurant: 'Restaurant', dhaba: 'Dhaba' };
export const KATORI_SOURCE = 'Katori';

export interface DishVersion { serving: string; unit: string; unitGrams: number; servingG: number; servingMl: number | null; kcal100: number; protein100: number; carbs100: number; fat100: number; confidence: string }
export interface Dish { slug: string; name: string; family: string; aliases: string[]; url: string; versions: Partial<Record<Prep, DishVersion>> }
export interface DishData { source: string; version: string; licence: string; url: string; credit: string; dishes: Dish[] }

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Food id of one version of a dish ("katori:dal-tadka:home"); the same dish and kitchen is the same food. */
export const dishFoodId = (slug: string, prep: Prep) => `katori:${slug}:${prep}`;
export function parseDishId(id: string): { slug: string; prep: Prep } | null {
  const m = /^katori:([a-z0-9-]+):(home|restaurant|dhaba)$/.exec(id);
  return m ? { slug: m[1]!, prep: m[2] as Prep } : null;
}

/** A dish version as a diary food: values per 100 g, its unit as the serving ("1 katori" = 150 g). */
export function dishFood(d: Dish, prep: Prep): Food | null {
  const v = d.versions[prep];
  if (!v) return null;
  return {
    id: dishFoodId(d.slug, prep), name: d.name, brand: KATORI_SOURCE, barcode: null, origin: 'custom',
    refAmount: 100, refUnit: 'g', servingSize: v.unitGrams, servingLabel: v.unit,
    kcal: v.kcal100, protein: v.protein100, carbs: v.carbs100, fat: v.fat100,
    sugars: null, saturates: null, fibre: null, salt: null, ingredients: null,
    // Kept with the food (compat foodOut keeps `source`): where the numbers come from.
    ...({ source: KATORI_SOURCE } as object),
  } as Food;
}

/** Dishes matching what was typed, best first: the name or another name exactly, then starting with it, then
 *  containing every word (name, other names or family, e.g. "dal" finds every dal). */
export function searchDishes(data: DishData | null, q: string, limit = 12): Dish[] {
  const want = norm(q);
  if (!data || want.length < 2) return [];
  const words = want.split(' ');
  const scored = data.dishes.map((d) => {
    const names = [d.name, ...d.aliases].map(norm);
    const hay = `${names.join(' ')} ${norm(d.family)}`;
    const score = names.includes(want) ? 3 : names.some((n) => n.startsWith(want)) ? 2 : words.every((w) => hay.includes(w)) ? 1 : 0;
    return { d, score };
  }).filter((x) => x.score > 0);
  return scored.sort((a, b) => b.score - a.score || a.d.name.length - b.d.name.length || a.d.name.localeCompare(b.d.name)).slice(0, limit).map((x) => x.d);
}

/** The dish's first version in Home → Restaurant → Dhaba order (every dish has a home version today). */
export const firstPrep = (d: Dish): Prep => PREPS.find((p) => d.versions[p]) ?? 'home';
