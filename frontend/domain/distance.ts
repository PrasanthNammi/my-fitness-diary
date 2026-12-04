// Distance in metres, kilometres, feet, yards or miles. Always stored in km (distanceKm, kept to 0.1 m); only what is
// shown and typed changes. Short-distance exercises (lunges, carries, sleds, rowing, swimming, sprints) default to
// metres, the rest to km. Each exercise in a workout or routine can use another unit (ExerciseBlock.distanceUnit,
// chosen from its column heading); a routine's choice carries into the workouts started from it.
export type DistanceUnit = 'm' | 'km' | 'ft' | 'yd' | 'mi';
export const DISTANCE_UNITS: DistanceUnit[] = ['m', 'km', 'ft', 'yd', 'mi'];
export const isDistanceUnit = (v: unknown): v is DistanceUnit => typeof v === 'string' && (DISTANCE_UNITS as string[]).includes(v);
const PER_KM: Record<DistanceUnit, number> = { m: 1000, km: 1, ft: 3280.84, yd: 1093.6133, mi: 0.621371 };
/** Spelled out, for screen readers and the unit list. */
export const DISTANCE_NAME: Record<DistanceUnit, string> = { m: 'metres', km: 'kilometres', ft: 'feet', yd: 'yards', mi: 'miles' };

const METRES = /lunge|carry|farmer|suitcase|waiter|yoke|sled|prowler|row(ing)?\b|rower|ski ?erg|swim|sprint|shuttle|bear crawl|crawl|drag|jump|bound/i;

/** Metres for weight + distance exercises (carries, drags, stairs) and the short ones by name; km otherwise. */
export const defaultDistanceUnit = (name: string | null | undefined, tracking?: string | null): 'm' | 'km' =>
  (tracking === 'weight_distance' || (name && METRES.test(name)) ? 'm' : 'km');

/** km as the number shown in `u` (metres, feet and yards whole; km and miles to 2 places). */
export const kmTo = (km: number, u: DistanceUnit) => { const v = km * PER_KM[u]; return u === 'km' || u === 'mi' ? Math.round(v * 100) / 100 : Math.round(v); };
/** A typed number in `u` back to km (0.1 m precision, as stored). */
export const toKmFrom = (n: number, u: DistanceUnit) => Math.round((n / PER_KM[u]) * 10000) / 10000;
/** "40 m", "5.2 km", "100 ft". */
export const fmtDistance = (km: number, u: DistanceUnit) => `${kmTo(km, u).toLocaleString()} ${u}`;
