// Loads the Indian dishes (public/data/katori.json) once; the service worker keeps it for offline use (cached at install).
import { useEffect, useState } from 'react';
import type { DishData } from '../domain/indianFoods';

let data: DishData | null = null, pending: Promise<DishData | null> | null = null;
export function loadDishes(): Promise<DishData | null> {
  if (data) return Promise.resolve(data);
  // A failed or unusable answer isn't kept: the next call asks again.
  return (pending ??= fetch('/data/katori.json').then((r) => (r.ok ? r.json() : null))
    .then((d: DishData | null) => { if (d && Array.isArray(d.dishes)) return (data = d); pending = null; return null; })
    .catch(() => { pending = null; return null; }));
}
/** The dishes, or null until loaded (the rest of search still works meanwhile). A failed load (offline, a network
 *  hiccup while the app updates) is tried again every few seconds instead of leaving the dishes out until a restart. */
export function useDishes(): DishData | null {
  const [d, setD] = useState<DishData | null>(data);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (d) return;
    let alive = true, timer: ReturnType<typeof setTimeout> | undefined;
    void loadDishes().then((x) => { if (!alive) return; if (x) setD(x); else if (tries < 20) timer = setTimeout(() => setTries((n) => n + 1), 3000); });
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [d, tries]);
  return d;
}
export const dishesNow = () => data;
