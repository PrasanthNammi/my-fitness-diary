// Which distance unit an exercise shows in: the one chosen for it in that workout or routine (ExerciseBlock.distanceUnit,
// from its column heading), else the default for its name (domain/distance.ts). Charts and records use the default.
import { defaultDistanceUnit, fmtDistance, type DistanceUnit } from '../domain/distance';
import { exercises } from '../data/repositories';

type Ex = { name?: string | null; tracking?: string | null } | null | undefined;

/** The default for an exercise: metres for short-distance ones (lunges, carries, sleds…), km otherwise. */
export const defaultUnitOf = (exerciseId: string | null | undefined, ex?: Ex): DistanceUnit => {
  const e = ex ?? (exerciseId ? exercises.byId(exerciseId) : null);
  return defaultDistanceUnit(e?.name, e?.tracking);
};

/** The unit for an exercise in a workout or routine. */
export const blockDistanceUnit = (b: { exerciseId: string; distanceUnit?: DistanceUnit }, ex?: Ex): DistanceUnit =>
  b.distanceUnit ?? defaultUnitOf(b.exerciseId, ex);

/** "40 m" / "5.2 km" / "100 ft": `unit` when the workout or routine chose one, else the exercise's default. */
export const distanceText = (km: number, exerciseId: string | null | undefined, unit?: DistanceUnit) => fmtDistance(km, unit ?? defaultUnitOf(exerciseId));

/** Choices kept on this phone by the version of 2 Dec 2026 (one per exercise for every workout): no longer used. */
export function forgetOldDistanceUnits() { try { localStorage.removeItem('mfd.distanceUnits'); } catch { /* nothing kept */ } }
