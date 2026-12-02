// What's in Health Connect (Settings → Health & devices): pure checks on the workouts it lists.

type Span = { start: number; end: number; app: string };

/** Workouts that two apps saved for the same time (e.g. Hevy and MFD both saving a gym session): Samsung Health
 *  then counts it twice. Pairs of overlapping sessions from different apps, by the later app's name. */
export function doubleSaved<T extends Span>(sessions: T[]): [T, T][] {
  const out: [T, T][] = [];
  sessions.forEach((a, i) => sessions.slice(i + 1).forEach((b) => {
    const overlap = Math.min(a.end, b.end) - Math.max(a.start, b.start);
    if (a.app !== b.app && overlap > 0.5 * Math.min(a.end - a.start, b.end - b.start)) out.push([a, b]);
  }));
  return out;
}

