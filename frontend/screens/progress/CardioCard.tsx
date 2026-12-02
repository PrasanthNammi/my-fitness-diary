import type { Workout } from '../../domain/types';
import { pace } from '../../domain/cardio';
import { fmtInt, fmtNum } from '../../lib/format';
import { SourceLine } from './HeartRate';

/** A run, walk or ride from Health Connect: best pace (speed for rides), calories, VO₂ max, steps and the splits. */
export function CardioCard({ w }: { w: Workout }) {
  const c = w.cardio;
  if (!c) return null;
  const ride = c.kind === 'cycling';
  const tiles = [
    ride ? ['Top speed', c.maxKmh != null ? fmtNum(c.maxKmh, 1) : '–', 'km/h'] : ['Best pace', pace(c.maxKmh), '/km'],
    ['Calories', c.kcal != null ? fmtInt(c.kcal) : '–', 'kcal'],
    ['VO₂ max', c.vo2max != null ? fmtNum(c.vo2max, 1) : '–', ''],
    ['Steps', c.steps != null ? fmtInt(c.steps) : '–', ''],
  ].filter(([, v]) => v !== '–');
  const splits = c.splits ?? [];
  const perKm = splits.map(([km, s]) => s / km), fastest = Math.min(...perKm), slowest = Math.max(...perKm);
  return (
    <div className="card card-pad cardio-card">
      {tiles.length > 0 && <div className="cardio-tiles">
        {tiles.map(([k, v, u]) => <div key={k}><span className="k">{k}</span><span className="v tnum">{v}{u && <small> {u}</small>}</span></div>)}
      </div>}
      {splits.length > 1 && <>
        <p className="hr-eyebrow">Splits</p>
        <div className="cardio-splits">
          {splits.map(([km, s], i) => {
            const p = s / km, best = p === fastest;
            return (
              <div key={i} className={`cardio-split${best ? ' best' : ''}`}>
                <span className="n tnum">{km === 1 ? i + 1 : fmtNum(km, 2)}</span>
                <span className="bar"><i style={{ width: `${slowest === fastest ? 100 : 35 + 65 * ((slowest - p) / (slowest - fastest))}%` }} /></span>
                <span className="p tnum">{pace(3600 / p)}<small> /km</small>{km !== 1 && <small className="t"> · {Math.floor(s / 60)}:{String(Math.round(s % 60)).padStart(2, '0')}</small>}</span>
              </div>
            );
          })}
        </div>
      </>}
      <SourceLine source="health" app={c.app} />
    </div>
  );
}
