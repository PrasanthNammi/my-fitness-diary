// Distance per exercise in metres or kilometres. Always stored in km (distanceKm); only what is shown and typed
// changes. Short-distance exercises (lunges, carries, sleds, rowing, swimming, sprints) default to metres; the person
// can switch any exercise by tapping the column heading.
export type DistanceUnit = 'm' | 'km';

const METRES = /lunge|carry|farmer|suitcase|waiter|yoke|sled|prowler|row(ing)?\b|rower|ski ?erg|swim|sprint|shuttle|bear crawl|crawl|drag|jump|bound/i;

/** Metres for weight + distance exercises (carries, drags, stairs) and the short ones by name; km otherwise. */
export const defaultDistanceUnit = (name: string | null | undefined, tracking?: string | null): DistanceUnit =>
  (tracking === 'weight_distance' || (name && METRES.test(name)) ? 'm' : 'km');

/** km as the number shown in `u` (metres whole, km to 2 places). */
export const kmTo = (km: number, u: DistanceUnit) => (u === 'm' ? Math.round(km * 1000) : Math.round(km * 100) / 100);
/** A typed number in `u` back to km (1 m precision). */
export const toKmFrom = (n: number, u: DistanceUnit) => Math.round((u === 'm' ? n / 1000 : n) * 1000) / 1000;
/** "40 m" or "5.2 km". */
export const fmtDistance = (km: number, u: DistanceUnit) => `${kmTo(km, u).toLocaleString()} ${u}`;
