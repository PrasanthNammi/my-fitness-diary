// The person's m / km choice per exercise (only the ones they switched), kept on this device. The default comes from
// the exercise name (domain/distance.ts).
import { useSyncExternalStore } from 'react';
import { defaultDistanceUnit, fmtDistance, type DistanceUnit } from '../domain/distance';
import { exercises } from '../data/repositories';

const KEY = 'mfd.distanceUnits';
let cache: Record<string, DistanceUnit> | null = null;
const listeners = new Set<() => void>();
const read = (): Record<string, DistanceUnit> => {
  if (cache) return cache;
  try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); cache = v && typeof v === 'object' ? v : {}; } catch { cache = {}; }
  return cache!;
};

type Ex = { name?: string | null; tracking?: string | null } | null | undefined;
export const distanceUnitOf = (exerciseId: string | null | undefined, ex: Ex): DistanceUnit =>
  (exerciseId && read()[exerciseId]) || defaultDistanceUnit(ex?.name, ex?.tracking);

export function setDistanceUnit(exerciseId: string, ex: Ex, u: DistanceUnit) {
  const next = { ...read() };
  if (u === defaultDistanceUnit(ex?.name, ex?.tracking)) delete next[exerciseId]; else next[exerciseId] = u;
  cache = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* still switched for this visit */ }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
/** Re-renders when any choice changes. */
export function useDistanceUnit(exerciseId: string | null | undefined, ex: Ex): DistanceUnit {
  return useSyncExternalStore(subscribe, () => distanceUnitOf(exerciseId, ex));
}

/** "40 m" / "5.2 km" for a distance of this exercise (name looked up for the default). */
export const distanceText = (km: number, exerciseId: string | null | undefined) =>
  fmtDistance(km, distanceUnitOf(exerciseId, exerciseId ? exercises.byId(exerciseId) : null));
