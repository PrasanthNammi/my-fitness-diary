// The person's m / km choice per exercise (only the ones they switched), kept in the diary so every phone and the
// website show the same (DB.distanceUnits, stored as mfdDistanceUnits). The default comes from the exercise name
// (domain/distance.ts). Until Dec 2026 the choice was kept on the device only: it moves into the diary once.
import { defaultDistanceUnit, fmtDistance, type DistanceUnit } from '../domain/distance';
import { exercises } from '../data/repositories';
import { getDB, subscribe, update, useDB } from '../data/store';

const OLD_KEY = 'mfd.distanceUnits';

type Ex = { name?: string | null; tracking?: string | null } | null | undefined;
const chosen = (units: Record<string, DistanceUnit>, exerciseId: string | null | undefined, ex: Ex): DistanceUnit =>
  (exerciseId && units[exerciseId]) || defaultDistanceUnit(ex?.name, ex?.tracking);

export const distanceUnitOf = (exerciseId: string | null | undefined, ex: Ex): DistanceUnit => chosen(getDB().distanceUnits, exerciseId, ex);

export function setDistanceUnit(exerciseId: string, ex: Ex, u: DistanceUnit) {
  update((d) => {
    const next = { ...d.distanceUnits };
    if (u === defaultDistanceUnit(ex?.name, ex?.tracking)) delete next[exerciseId]; else next[exerciseId] = u;
    d.distanceUnits = next;
  });
}

/** Re-renders when any choice changes. */
export function useDistanceUnit(exerciseId: string | null | undefined, ex: Ex): DistanceUnit {
  return useDB((d) => chosen(d.distanceUnits, exerciseId, ex));
}

/** "40 m" / "5.2 km" for a distance of this exercise (name looked up for the default). */
export const distanceText = (km: number, exerciseId: string | null | undefined) =>
  fmtDistance(km, distanceUnitOf(exerciseId, exerciseId ? exercises.byId(exerciseId) : null));

/** Choices saved on this device (until Dec 2026) move into the diary once it is loaded (the diary's own choice wins). */
export function moveOldDistanceUnits(): () => void {
  let old: Record<string, DistanceUnit> = {};
  try { old = JSON.parse(localStorage.getItem(OLD_KEY) || '{}') || {}; } catch { /* nothing to move */ }
  if (!old || typeof old !== 'object' || !Object.keys(old).length) { try { localStorage.removeItem(OLD_KEY); } catch { /* fine */ } return () => undefined; }
  let off = () => undefined as void, done = false;
  const tryMove = () => {
    if (done || !getDB().signedIn) return;
    done = true; // also stops the store's own notification below from moving again
    try {
      update((d) => {
        const next = { ...d.distanceUnits };
        for (const [k, u] of Object.entries(old)) if (!(k in next) && (u === 'm' || u === 'km')) next[k] = u;
        d.distanceUnits = next;
      });
      localStorage.removeItem(OLD_KEY);
      off();
    } catch { done = false; /* not loaded yet: next change */ }
  };
  off = subscribe(tryMove);
  tryMove();
  return () => off();
}
