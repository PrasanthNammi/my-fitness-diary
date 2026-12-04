// "Workout in progress" in the Android app (2.3+): while a workout runs, the app keeps a notification with the
// workout's name, its running time, where you are (exercise, set) and the sets done. It is a foreground service, so
// Android keeps MFD running in the background: sets logged on the watch go into the workout (and the cloud) the
// moment they arrive, not when MFD is opened again. Rests show in the same notification (the rest countdown).
import { workoutNote } from '../domain/workoutNote';
import { getDB, subscribe } from '../data/store';
import { exercises } from '../data/repositories';
import { exerciseImageUrl } from '../screens/training/ExercisePicker';
import { appVersion, newer } from './appUpdate';
import { inApp, tell } from './native';

export const WORKOUT_NOTE_FROM = '2.3.0';
export const workoutNoteSupported = () => { const v = appVersion(); return inApp() && !!v && !newer(WORKOUT_NOTE_FROM, v); };

/** Keeps the app's notification in step with the running workout (Android app 2.3+). Returns the stop function. */
export function installWorkoutNotification() {
  if (!workoutNoteSupported()) return () => undefined;
  let last = '';
  const send = () => {
    // Only from a loaded diary: an empty one while MFD starts would end the notification mid-workout.
    if (!getDB().signedIn) return;
    const note = workoutNote(getDB().active, exercises.byId, exerciseImageUrl);
    const json = JSON.stringify(note);
    if (json === last) return;
    last = json;
    tell('workout', note ? { active: true, ...note } : { active: false });
  };
  send();
  return subscribe(send);
}
