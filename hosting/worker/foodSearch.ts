// search_food_database (ChatGPT / Claude): Indian dishes from Katori (bundled, CC BY 4.0) and packaged foods from
// Open Food Facts (live search, ODbL), so log_meal can use real values instead of guesses. Only the search words go
// to Open Food Facts; nothing about the user. The diary isn't touched here.
import katori from '../../public/data/katori.json';
import { searchDishes, PREPS, type DishData } from '../../frontend/domain/indianFoods';

const r1 = (x: number) => Math.round(x * 10) / 10;
type Fetch = typeof fetch;

/** Katori dishes for the words, each version (home / restaurant / dhaba) with its unit, grams and values per unit and per 100 g. */
export function katoriMatches(q: string, limit = 6) {
  return searchDishes(katori as DishData, q, limit).map((d) => ({
    name: d.name, source: 'Katori (getkatori.com/data, CC BY 4.0)',
    versions: PREPS.flatMap((p) => {
      const v = d.versions[p];
      if (!v) return [];
      const k = v.unitGrams / 100;
      return [{ kitchen: p, unit: v.unit, grams_per_unit: v.unitGrams, per_unit: { kcal: Math.round(v.kcal100 * k), protein_g: r1(v.protein100 * k), carbs_g: r1(v.carbs100 * k), fat_g: r1(v.fat100 * k) },
        per_100g: { kcal: v.kcal100, protein_g: v.protein100, carbs_g: v.carbs100, fat_g: v.fat100 } }];
    }),
  }));
}

/** Open Food Facts products for the words (per 100 g, with the serving size and barcode when known). */
export async function offMatches(q: string, fetcher: Fetch = fetch, limit = 6) {
  const url = new URL('https://world.openfoodfacts.org/cgi/search.pl');
  url.search = new URLSearchParams({ search_terms: q, search_simple: '1', action: 'process', json: '1', page_size: String(limit * 2),
    fields: 'code,product_name,brands,serving_size,nutriments' }).toString();
  const r = await fetcher(url, { headers: { 'User-Agent': 'MyFitnessDiary/2.2 (fitness diary connector)' }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error('off ' + r.status);
  const body = await r.json() as { products?: { code?: string; product_name?: string; brands?: string; serving_size?: string; nutriments?: Record<string, unknown> }[] };
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? r1(v) : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? r1(Number(v)) : null);
  return (body.products ?? []).flatMap((p) => {
    const n = p.nutriments ?? {}, kcal = num(n['energy-kcal_100g']);
    if (!p.product_name?.trim() || kcal === null) return [];
    return [{ name: p.product_name.trim().slice(0, 120), brand: p.brands?.split(',')[0]?.trim() || null, barcode: p.code || null, serving_size: p.serving_size || null, source: 'Open Food Facts (ODbL)',
      per_100g: { kcal, protein_g: num(n.proteins_100g), carbs_g: num(n.carbohydrates_100g), fat_g: num(n.fat_100g), fibre_g: num(n.fiber_100g), sugars_g: num(n.sugars_100g), saturated_fat_g: num(n['saturated-fat_100g']), salt_g: num(n.salt_100g) } }];
  }).slice(0, limit);
}

/** Both, Indian dishes first; a failed Open Food Facts search still returns the dishes (with a note). */
export async function searchFoodDatabase(q: string, fetcher: Fetch = fetch) {
  const dishes = katoriMatches(q);
  let products: Awaited<ReturnType<typeof offMatches>> = [], note: string | undefined;
  try { products = await offMatches(q, fetcher); } catch { note = 'Open Food Facts did not answer; try again later.'; }
  return { indian_dishes: dishes, packaged_foods: products, ...(note ? { note } : {}),
    how_to_log: 'Use the values for the amount eaten in log_meal (name, kcal, protein, carbs, fat, plus fibre, sugars, saturated_fat and salt when given; leave out what is null). For a packaged food also pass brand and barcode.' };
}
