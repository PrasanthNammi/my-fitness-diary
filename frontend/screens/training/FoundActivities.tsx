import { noteFeature } from '../../lib/usage';
import { useState } from 'react';
import { Activity, Bike, Footprints, X } from 'lucide-react';
import { CARDIO_EXERCISE, CARDIO_LABEL, movingSec, newActivities, workoutFromActivity, type CardioKind, type FoundActivity } from '../../domain/cardio';
import { useDB } from '../../data/store';
import { exercises, workouts as workoutRepo } from '../../data/repositories';
import { skipActivity, skippedActivities, useFoundActivities } from '../../lib/health';
import { duration, fmtNum, uid } from '../../lib/format';
import { navigate } from '../../lib/router';
import { toast } from '../../components/ui';

export const CARDIO_ICON: Record<CardioKind, typeof Activity> = { running: Activity, walking: Footprints, cycling: Bike };

/** Training → History: runs, walks and rides from Samsung Health (via Health Connect) not yet in the diary, each with
 *  Add and Skip. Nothing is added without a tap. */
export function FoundActivities() {
  const found = useFoundActivities();
  const done = useDB((d) => d.workouts);
  const [skipped, setSkipped] = useState(skippedActivities);
  const list = newActivities(found, done, skipped).slice(0, 3);
  if (!list.length) return null;
  const apps = [...new Set(list.map((a) => a.app))];
  const add = (a: FoundActivity) => {
    const ex = exercises.byId(CARDIO_EXERCISE[a.kind]);
    if (!ex) { toast('Couldn’t add this. Please try again.'); return; }
    const w = workoutFromActivity(a, ex.id, uid(), uid());
    workoutRepo.addWorkout(w);
    noteFeature('run_added');
    toast(`${CARDIO_LABEL[a.kind]} added`);
    navigate(`/training/history/${w.id}`);
  };
  const skip = (a: FoundActivity) => { skipActivity(a.id); setSkipped(skippedActivities()); };
  return (
    <section className="found" aria-label="From Health Connect">
      <p className="hd-eyebrow">From {apps.length === 1 ? apps[0] : 'Health Connect'}</p>
      {list.map((a) => {
        const Icon = CARDIO_ICON[a.kind], d = new Date(a.start);
        return (
          <div key={a.id} className={`card found-row k-${a.kind}`}>
            <span className="found-ic"><Icon aria-hidden="true" /></span>
            <span className="grow">
              <b>{a.title?.trim() || CARDIO_LABEL[a.kind]}</b>
              <span className="tnum">{a.km != null ? `${fmtNum(a.km, 2)} km · ` : ''}{duration(movingSec(a.speed, (a.end - a.start) / 1000) ?? (a.end - a.start) / 1000)}</span>
              <small className="tnum">{d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · {d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}{apps.length > 1 ? ` · ${a.app}` : ''}</small>
            </span>
            <button className="icon-btn found-skip" aria-label={`Skip ${CARDIO_LABEL[a.kind].toLowerCase()}`} onClick={() => skip(a)}><X /></button>
            <button className="btn btn-primary btn-sm" onClick={() => add(a)}>Add</button>
          </div>
        );
      })}
    </section>
  );
}
