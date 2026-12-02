// Runs, walks and rides from Health Connect (Samsung Health on the watch): what was found, what MFD keeps, pace and
// splits. Pure (no store, no network) so it can be tested. Nothing is added until the person taps Add.
import type { HeartRateSeries, Workout } from './types';
import { heartSeries } from './heartRate';

export type CardioKind = 'running' | 'walking' | 'cycling';
export const CARDIO_LABEL: Record<CardioKind, string> = { running: 'Running', walking: 'Walking', cycling: 'Cycling' };
/** Catalogue exercise each kind is logged as (distance and time, like a run typed in by hand). */
export const CARDIO_EXERCISE: Record<CardioKind, string> = { running: 'running', walking: 'walking', cycling: 'cycling' };

/** One activity in Health Connect from another app (the phone app reads it; see android Health.activities). */
export interface FoundActivity {
  id: string; kind: CardioKind; title: string | null; app: string; start: number; end: number;
  km: number | null; kcal: number | null; avgKmh: number | null; maxKmh: number | null; vo2max: number | null; steps: number | null;
  /** Speed readings: [seconds from the start, km/h]. */
  speed: [number, number][];
  /** Heart rate readings: [seconds from the start, bpm]. */
  heart: [number, number][];
}

/** What MFD keeps with the workout (stored with it like the heart rate). */
export interface CardioDetails {
  kind: CardioKind; app: string; healthId: string;
  km: number | null; kcal: number | null; avgKmh: number | null; maxKmh: number | null; vo2max: number | null; steps: number | null;
  /** Seconds each whole kilometre took, then the last part: [km covered, seconds]. Estimated from speed. */
  splits: [number, number][] | null;
  /** Time moving, without pauses (null when unknown: the whole time counts). */
  movingSec?: number | null;
}

/** Average speed over the whole activity: distance ÷ time when both are known (what Samsung Health shows), else the
 *  app's own average. */
export const avgKmh = (c: Pick<CardioDetails, 'km' | 'avgKmh'>, durationSec: number) => (c.km && durationSec > 0 ? c.km / (durationSec / 3600) : c.avgKmh);

/** Pace from km/h as m:ss per km ("–" when unknown or standing still). */
export function pace(kmh: number | null | undefined): string {
  if (!kmh || kmh < 0.5) return '–';
  const s = Math.round(3600 / kmh);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Readings further apart than this are a pause (the watch stops sending speed while paused). */
const PAUSE_SEC = 10;
const cleanSpeed = (speed: [number, number][], durationSec: number) =>
  speed.filter(([t, v]) => Number.isFinite(t) && Number.isFinite(v) && t >= 0 && t <= durationSec && v >= 0 && v < 120).sort((a, b) => a[0] - b[0]);
/** Dense enough to tell moving from pausing (a reading every few seconds while moving, like a watch workout). */
const dense = (pts: [number, number][], durationSec: number) => pts.length >= 2 && pts.length >= durationSec / 30;

/** Time moving, without pauses (what Samsung Health calls workout duration): the time between speed readings at
 *  most 10 s apart. Null when the readings are too sparse to tell. */
export function movingSec(speed: [number, number][], durationSec: number): number | null {
  const pts = cleanSpeed(speed, durationSec);
  if (!dense(pts, durationSec)) return null;
  let s = 0;
  for (let i = 1; i < pts.length; i++) { const g = pts[i]![0] - pts[i - 1]![0]; if (g <= PAUSE_SEC) s += g; }
  return Math.round(s);
}

/** Splits per kilometre from speed readings, on the moving clock (pauses count neither time nor distance): each
 *  whole kilometre's seconds, then the last part [km, seconds]. Null when the readings are too sparse or cover under
 *  half a kilometre. */
export function splitsFromSpeed(speed: [number, number][], durationSec: number): [number, number][] | null {
  const pts = cleanSpeed(speed, durationSec);
  if (!dense(pts, durationSec)) return null;
  const out: [number, number][] = [];
  let km = 0, clock = 0, splitAt = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [t, v] = pts[i]!, g = pts[i + 1]![0] - t;
    if (g > PAUSE_SEC || g <= 0) continue;
    const dist = (v / 3600) * g;
    if (v > 0 && km + dist >= out.length + 1) {
      const need = out.length + 1 - km, at = clock + need / (v / 3600);
      out.push([1, Math.round(at - splitAt)]); splitAt = at;
    }
    km += dist; clock += g;
  }
  const rest = Math.round((km - out.length) * 100) / 100;
  if (rest >= 0.05) out.push([rest, Math.round(clock - splitAt)]);
  return km >= 0.5 ? out : null;
}

/** Heart rate in the workout's 15-second steps (like the watch), when there are enough readings to draw. */
function heartFrom(heart: [number, number][], durationSec: number): HeartRateSeries | null {
  const interval = 15, n = Math.floor(durationSec / interval) + 1;
  const sum = new Array<number>(n).fill(0), count = new Array<number>(n).fill(0);
  for (const [t, bpm] of heart) {
    if (!(t >= 0 && t <= durationSec && bpm >= 30 && bpm <= 250)) continue;
    const i = Math.min(n - 1, Math.floor(t / interval)); sum[i] += bpm; count[i] += 1;
  }
  if (count.filter(Boolean).length < 4) return null;
  return heartSeries({ interval, bpm: sum.map((s, i) => (count[i] ? s / count[i]! : 0)) }, 'health');
}

/** The diary workout for a found activity: one exercise (Running, Walking or Cycling) with its distance and time,
 *  its heart rate, and the details from Health Connect. `exerciseId` is the catalogue's id for the kind. */
export function workoutFromActivity(a: FoundActivity, exerciseId: string, id: string, setId: string): Workout {
  const durationSec = Math.max(1, Math.round((a.end - a.start) / 1000));
  const hr = heartFrom(a.heart, durationSec);
  const moving = movingSec(a.speed, durationSec);
  const cardio: CardioDetails = { kind: a.kind, app: a.app, healthId: a.id, km: a.km, kcal: a.kcal, avgKmh: a.km ? a.km / ((moving ?? durationSec) / 3600) : a.avgKmh,
    maxKmh: a.maxKmh, vo2max: a.vo2max, steps: a.steps, splits: a.kind === 'cycling' ? null : splitsFromSpeed(a.speed, durationSec), movingSec: moving };
  return {
    id, title: a.title?.trim() || CARDIO_LABEL[a.kind], routineId: null, startedAt: a.start, endedAt: a.end,
    exercises: [{ id: id + ':0', exerciseId, tracking: 'distance_time', restSec: 0, note: '', supersetId: null,
      sets: [{ id: setId, type: 'normal', weightKg: null, reps: null, timeSec: moving ?? durationSec, distanceKm: a.km != null ? Math.round(a.km * 100) / 100 : null, rpe: null, done: true, doneAt: a.end }] }],
    ...(hr ? { heartRate: hr } : {}), cardio,
  } as Workout;
}

/** Walks shorter than this aren't offered. */
export const MIN_WALK_MS = 30 * 60_000;

/** Activities not yet in the diary and not skipped (walks only from 30 minutes): newest first. A workout added from it (same Health Connect id)
 *  or one of the person's own covering most of its time counts as already there. */
export function newActivities(found: FoundActivity[], workouts: Pick<Workout, 'startedAt' | 'endedAt' | 'cardio' | 'exercises'>[], skipped: readonly string[]): FoundActivity[] {
  const added = new Set(workouts.map((w) => w.cardio?.healthId).filter(Boolean));
  const day = (t: number) => new Date(t).toDateString();
  // Logged some other way already: a workout covering most of its time, or one that day with the same exercise
  // (ChatGPT and MFD AI log a run without its exact time).
  const overlaps = (a: FoundActivity) => workouts.some((w) => !w.cardio && (Math.min(w.endedAt, a.end) - Math.max(w.startedAt, a.start) > 0.5 * (a.end - a.start)
    || (day(w.startedAt) === day(a.start) && w.exercises.some((b) => b.exerciseId === CARDIO_EXERCISE[a.kind]))));
  // Samsung notices lots of short walks on its own; only walks of 30 minutes or more are offered (the user's choice).
  const worthIt = (a: FoundActivity) => a.kind !== 'walking' || a.end - a.start >= MIN_WALK_MS;
  return found.filter((a) => worthIt(a) && !added.has(a.id) && !skipped.includes(a.id) && !overlaps(a)).sort((a, b) => b.start - a.start);
}

/** A run, walk or ride however it was logged (Samsung, ChatGPT, MFD AI, by hand, a friend's copy): imported details
 *  when there are some, else a workout whose only exercises are distance-and-time ones (Running, Cycling…), summed
 *  from its sets. Null for anything else (a gym workout). Rides show speed; everything else pace. */
export interface RunSummary { ride: boolean; km: number | null; sec: number; kmh: number | null; app: string | null }
export function runSummary(w: Pick<Workout, 'startedAt' | 'endedAt' | 'exercises' | 'cardio'>): RunSummary | null {
  const total = Math.max(0, (w.endedAt - w.startedAt) / 1000);
  if (w.cardio) { const sec = w.cardio.movingSec ?? total; return { ride: w.cardio.kind === 'cycling', km: w.cardio.km, sec, kmh: avgKmh(w.cardio, sec), app: w.cardio.app }; }
  const blocks = w.exercises.filter((b) => b.sets.some((x) => x.done));
  if (!blocks.length || !blocks.every((b) => b.tracking === 'distance_time')) return null;
  const sets = blocks.flatMap((b) => b.sets.filter((x) => x.done));
  const km = sets.reduce((n, x) => n + (x.distanceKm ?? 0), 0), timed = sets.reduce((n, x) => n + (x.timeSec ?? 0), 0);
  if (km <= 0) return null;
  const sec = timed > 0 ? timed : total;
  return { ride: blocks.every((b) => /cycl|bik|spin/i.test(b.exerciseId)), km: Math.round(km * 100) / 100, sec, kmh: sec > 0 ? km / (sec / 3600) : null, app: null };
}
