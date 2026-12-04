// What the Android app's "Workout in progress" notification shows for the running workout (lib/workoutNotification.ts).
import type { ActiveWorkout, Exercise } from './types';

export type WorkoutNote = {
  id: string; title: string; startedAt: number;
  /** The exercise up next (its first set not done yet), and which set: "Set 3 of 4". Null when every set is done. */
  exercise: string | null; set: string | null; image: string | null;
  done: number; total: number;
};

/** What the notification shows for the running workout (null: none running). */
export function workoutNote(a: ActiveWorkout | null, byId: (id: string) => Exercise | undefined, image: (ex: Exercise | undefined) => string | null = () => null): WorkoutNote | null {
  if (!a) return null;
  let done = 0, total = 0, exercise: string | null = null, set: string | null = null, img: string | null = null;
  for (const b of a.exercises) {
    const n = b.sets.length, d = b.sets.filter((s) => s.done).length;
    total += n; done += d;
    if (exercise === null && d < n) {
      const ex = byId(b.exerciseId);
      exercise = ex?.name ?? 'Exercise';
      set = `Set ${b.sets.findIndex((s) => !s.done) + 1} of ${n}`;
      img = image(ex);
    }
  }
  return { id: a.id, title: (a.title || 'Workout').slice(0, 80), startedAt: a.startedAt, exercise: exercise?.slice(0, 80) ?? null, set, image: img, done, total };
}
