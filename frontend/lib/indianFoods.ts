// Loads the Indian dishes (public/data/katori.json) once; the service worker keeps it for offline use.
import { useEffect, useState } from 'react';
import type { DishData } from '../domain/indianFoods';

let data: DishData | null = null, pending: Promise<DishData | null> | null = null;
export function loadDishes(): Promise<DishData | null> {
  if (data) return Promise.resolve(data);
  return (pending ??= fetch('/data/katori.json').then((r) => (r.ok ? r.json() : null)).then((d: DishData | null) => (data = d)).catch(() => { pending = null; return null; }));
}
/** The dishes, or null until loaded (or when the file can't be fetched: the rest of search still works). */
export function useDishes(): DishData | null {
  const [d, setD] = useState<DishData | null>(data);
  useEffect(() => { if (!d) void loadDishes().then(setD); }, [d]);
  return d;
}
export const dishesNow = () => data;
