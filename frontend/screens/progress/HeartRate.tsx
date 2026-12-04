import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, ClipboardList, Heart, Watch } from 'lucide-react';
import { getDB, useDB } from '../../data/store';
import { exerciseName, exercises, workouts as workoutRepo } from '../../data/repositories';
import type { HeartRateSeries, Workout } from '../../domain/types';
import { HR_ZONES, estimateKcal, exerciseSections, fillFromSamples, filledPoints, heartBetween, heartCoverageSec, heartMin, maxHeartRate, seriesFromSamples, zoneIndex, zoneSeconds } from '../../domain/heartRate';
import { readWorkoutHeart } from '../../lib/health';
import { duration, fmtInt, longDate, toISODate } from '../../lib/format';
import { navigate } from '../../lib/router';
import { Empty, TopBar } from '../../components/ui';
import { ExerciseThumb } from '../training/ExercisePicker';

const zoneColor = (i: number) => `var(--hr-z${i + 1})`;

/** Age, sex and the weight on the workout's day, for zones and calories. */
function usePerson(w: Workout | undefined) {
  const profile = useDB((d) => d.profile), weights = useDB((d) => d.weights);
  const day = w ? toISODate(new Date(w.startedAt)) : '';
  const kg = [...weights].reverse().find((x) => x.date <= day)?.kg ?? profile?.weightKg ?? null;
  return { max: maxHeartRate(profile?.age), age: profile?.age ?? null, sex: profile?.sex ?? null, kg };
}

/** Where the readings came from and, when they don't cover the whole workout, how many minutes they do. */
export function SourceLine({ source, app, w }: { source: HeartRateSeries['source']; app?: string; w?: Workout }) {
  const from = source === 'watch' ? (w?.heartRateFilledSec ? 'Galaxy Watch + Health Connect' : 'Galaxy Watch') : app ? `${app} via Health Connect` : 'Health Connect';
  const total = w ? (w.endedAt - w.startedAt) / 1000 : 0, covered = w?.heartRate ? heartCoverageSec(w.heartRate, total) : total;
  const part = total >= 120 && covered < total - 60 ? ` · ${Math.round(covered / 60)} of ${Math.round(total / 60)} min` : '';
  return <p className="hr-source"><Watch aria-hidden="true" />From {from}<span className="tnum">{part}</span></p>;
}

/** Zone 5 at the top: each zone's colour, name, bpm range, a bar of its share, minutes and percent. */
export function ZoneRows({ seconds, max }: { seconds: number[]; max: number }) {
  const total = seconds.reduce((a, b) => a + b, 0) || 1;
  const top = Math.max(...seconds, 1);
  return (
    <div className="hr-zone-rows">
      {HR_ZONES.map((z, i) => ({ z, i })).reverse().map(({ z, i }) => {
        const sec = seconds[i] ?? 0, from = Math.round(z.from * max), to = i < HR_ZONES.length - 1 ? Math.round(HR_ZONES[i + 1]!.from * max) - 1 : null;
        return (
          <div key={z.z} className="hr-zone-row" aria-label={`Zone ${z.z}, ${z.label}: ${Math.round(sec / 60)} minutes`}>
            <span className="tag" style={{ background: zoneColor(i) }}>Z{z.z}</span>
            <span className="name">{z.label}<small className="tnum">{i === 0 ? `< ${to! + 1}` : to === null ? `${from}+` : `${from}–${to}`} bpm</small></span>
            <span className="bar"><i style={{ width: `${(sec / top) * 100}%`, background: zoneColor(i) }} /></span>
            <span className="mins tnum">{Math.round(sec / 60)}<small> min</small></span>
            <span className="pct tnum">{Math.round((sec / total) * 100)}%</span>
          </div>
        );
      })}
    </div>
  );
}

const tried = new Set<string>();
/** Once per visit, readings from Health Connect (e.g. a Samsung Health or Hevy workout on the watch) are added to a
 *  workout: the whole series when it has none (when dense enough to draw), else only the stretches the MFD watch
 *  missed (e.g. while another app had its sensor). Nothing already there is replaced. */
export function useHeartFromHealth(w: Workout | undefined) {
  useEffect(() => {
    if (!w || tried.has(w.id)) return;
    const durationSec = (w.endedAt - w.startedAt) / 1000;
    // A full series, or one already filled: nothing to add.
    if (w.heartRate && (w.heartRateFilledSec || heartCoverageSec(w.heartRate, durationSec) >= durationSec - 60)) return;
    tried.add(w.id);
    void readWorkoutHeart(w.startedAt, w.endedAt).then((r) => {
      const now = getDB().workouts.find((x) => x.id === w.id) ?? w;
      if (!r) return;
      if (!now.heartRate) {
        const hr = seriesFromSamples(r.samples, durationSec);
        if (hr) workoutRepo.updateWorkout({ ...now, heartRate: hr });
        return;
      }
      if (now.heartRateFilledSec) return;
      const filled = fillFromSamples(now.heartRate, r.samples, durationSec);
      if (filled) workoutRepo.updateWorkout({ ...now, heartRate: filled.series, heartRateFilledSec: filled.addedSec });
    });
  }, [w?.id, !!w?.heartRate]);
}

/** Summary card on a finished workout; opens the full graph. Nothing when the workout has no heart rate. */
export function HeartRateCard({ w }: { w: Workout }) {
  const who = usePerson(w);
  const hr = w.heartRate;
  if (!hr) return null;
  const minutes = (w.endedAt - w.startedAt) / 60_000;
  const kcal = w.cardio?.kcal ?? estimateKcal(hr.avg, minutes, who.kg, who.age, who.sex);
  return (
    <button className="card card-pad hr-card" onClick={() => navigate(`/training/history/${w.id}/heart`)} aria-label="Open heart rate">
      <div className="hr-head"><Heart aria-hidden="true" className="hr-icon" /><b>Heart rate</b><ChevronRight aria-hidden="true" className="muted" /></div>
      <div className="hr-stats">
        <div><div className="k">Average</div><div className="v">{hr.avg} <small>bpm</small></div></div>
        <div><div className="k">Max</div><div className="v">{hr.max} <small>bpm</small></div></div>
        <div><div className="k">Calories</div><div className="v">{kcal === null ? '–' : fmtInt(kcal)} <small>{w.cardio?.kcal != null ? 'kcal' : 'kcal est.'}</small></div></div>
      </div>
      <Curve hr={hr} w={w} mini />
      <SourceLine source={hr.source} app={w.cardio?.app} w={w} />
    </button>
  );
}

/** Minutes on the time axis: about five labels whatever the length. */
const tickStep = (minutes: number) => [1, 2, 5, 10, 15, 20, 30, 60].find((m) => minutes / m <= 6) ?? 120;

/** The heart rate as a filled curve (short pauses between readings joined with a line), the bpm scale on the right,
 *  minutes below and, on the full page, each exercise's picture where it started. Dragging along it shows the bpm
 *  and the exercise at that moment (`onPick`). */
function Curve({ hr, w, mini, picked, onPick }: { hr: HeartRateSeries; w: Workout; mini?: boolean; picked?: number | null; onPick?: (t: number | null) => void }) {
  const total = Math.max(hr.interval, (w.endedAt - w.startedAt) / 1000);
  const pts = useMemo(() => filledPoints(hr), [hr]);
  const sections = mini ? [] : exerciseSections(w);
  const W = 340, H = mini ? 72 : 190, R = mini ? 0 : 30;
  const lo = Math.floor((heartMin(hr) - 5) / 5) * 5, hi = Math.ceil((hr.max + 5) / 5) * 5;
  const x = (t: number) => (Math.min(t, total) / total) * (W - R), y = (b: number) => H - ((b - lo) / (hi - lo)) * H;
  // Runs of values; a silence over 10 minutes splits the curve.
  const runs: (typeof pts)[] = [];
  pts.forEach((p, i) => { if (!i || p.t - pts[i - 1]!.t > hr.interval * 1.5) runs.push([]); runs[runs.length - 1]!.push(p); });
  const line = (r: typeof pts) => r.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.bpm).toFixed(1)}`).join('');
  const area = (r: typeof pts) => `${line(r)}L${x(r[r.length - 1]!.t).toFixed(1)},${H}L${x(r[0]!.t).toFixed(1)},${H}Z`;
  const step = tickStep(total / 60), ticks = Array.from({ length: Math.floor(total / 60 / step) + 1 }, (_, i) => i * step);
  const at = picked == null ? null : pts.reduce<(typeof pts)[number] | null>((best, p) => (!best || Math.abs(p.t - picked) < Math.abs(best.t - picked) ? p : best), null);
  const pick = (e: React.PointerEvent) => {
    if (!onPick) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const t = ((e.clientX - r.left) / (r.width * (W - R) / W)) * total;
    onPick(Math.max(0, Math.min(total, t)));
  };
  const id = mini ? 'hr-fill-mini' : 'hr-fill';
  return (
    <div className={`hr-curve${mini ? ' mini' : ''}`}
      onPointerDown={(e) => { if (!onPick) return; try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* keep following without capture */ } pick(e); }}
      onPointerMove={(e) => { if (onPick && e.buttons) pick(e); }}>
      <svg viewBox={`0 0 ${W} ${H + (mini ? 0 : 22)}`} role="img" aria-label={`Heart rate during the workout, average ${hr.avg}, max ${hr.max} bpm`}>
        <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--failure)" stopOpacity={mini ? 0.35 : 0.45} /><stop offset="1" stopColor="var(--failure)" stopOpacity={0.04} /></linearGradient></defs>
        {!mini && <>
          {[hi, Math.round((hi + lo) / 2), lo].map((b) => <g key={b}><line x1={0} x2={W - R} y1={y(b)} y2={y(b)} className="hr-grid" /><text x={W - R + 6} y={y(b) + 4} className="hr-axis">{b}</text></g>)}
          {ticks.map((m) => <g key={m}><line x1={x(m * 60)} x2={x(m * 60)} y1={0} y2={H} className="hr-grid dashed" /><text x={x(m * 60)} y={H + 16} className="hr-axis" textAnchor={m ? 'middle' : 'start'}>{m} min</text></g>)}
        </>}
        {runs.map((r, i) => <g key={i}><path d={area(r)} fill={`url(#${id})`} /><path d={line(r)} fill="none" stroke="var(--failure)" strokeWidth={mini ? 1.6 : 2} strokeLinejoin="round" strokeLinecap="round" /></g>)}
        {at && <g><line x1={x(at.t)} x2={x(at.t)} y1={0} y2={H} stroke="var(--text)" strokeWidth={1.5} /><circle cx={x(at.t)} cy={y(at.bpm)} r={5} fill="var(--failure)" stroke="var(--surface)" strokeWidth={2} /></g>}
      </svg>
      {sections.length > 0 && <div className="hr-ex-track" style={{ width: `${((W - R) / W) * 100}%` }} aria-hidden="true">
        {sections.map((sec, i) => <span key={i} className={`seg${i % 2 ? ' alt' : ''}`} style={{ left: `${(x(sec.start) / (W - R)) * 100}%`, width: `${((x(sec.end) - x(sec.start)) / (W - R)) * 100}%` }} />)}
        {sections.filter((sec, i) => i === 0 || sections[i - 1]!.exerciseId !== sec.exerciseId).map((sec, i) =>
          <span key={i} className="pic" style={{ left: `${(x(sec.start) / (W - R)) * 100}%` }}><ExerciseThumb exercise={exercises.byId(sec.exerciseId)} /></span>)}
      </div>}
    </div>
  );
}

/** Full heart-rate page for a finished workout. */
export function HeartRatePage({ id }: { id: string }) {
  const w = useDB((d) => d.workouts.find((x) => x.id === id));
  const who = usePerson(w);
  const [picked, setPicked] = useState<number | null>(null);
  const perExercise = useMemo(() => {
    if (!w?.heartRate) return [];
    const hr = w.heartRate, by = new Map<string, { sum: number; n: number }>();
    for (const s of exerciseSections(w)) {
      const part = heartBetween(hr, s.start, s.end);
      if (!part) continue;
      const n = Math.max(1, Math.round((s.end - s.start) / hr.interval)), cur = by.get(s.exerciseId) ?? { sum: 0, n: 0 };
      by.set(s.exerciseId, { sum: cur.sum + part.avg * n, n: cur.n + n });
    }
    return [...by].map(([exerciseId, v]) => ({ exerciseId, avg: Math.round(v.sum / v.n) }));
  }, [w]);
  if (!w?.heartRate) {
    return (
      <>
        <TopBar title="Heart rate" back={`/training/history/${id}`} />
        <div className="screen"><Empty icon={ClipboardList} title="No heart rate">This workout has no heart-rate readings.</Empty></div>
      </>
    );
  }
  const hr = w.heartRate, total = (w.endedAt - w.startedAt) / 1000;
  const sections = exerciseSections(w);
  const now = picked == null ? null : sections.find((x) => picked >= x.start && picked <= x.end) ?? null;
  const range = picked == null ? null : heartBetween(hr, Math.max(0, picked - 30), picked + 30);
  const kcal = w.cardio?.kcal ?? estimateKcal(hr.avg, total / 60, who.kg, who.age, who.sex);
  return (
    <>
      <TopBar title="Heart rate" back={`/training/history/${id}`} bordered center />
      <div className="screen hr-page">
        <div className="card card-pad">
          <div className="hr-readout" aria-live="polite">
            {picked == null ? <>
              <span className="who"><b>{w.title}</b><small className="muted">{longDate(w.startedAt)} · {duration(total)}</small></span>
            </> : <>
              {now && <ExerciseThumb exercise={exercises.byId(now.exerciseId)} />}
              <span className="who"><small className="muted ellipsis">{now ? exerciseName(now.exerciseId) : 'Between exercises'}</small>
                <b className="tnum">{range ? (range.min === range.max ? `${range.min}` : `${range.min}–${range.max}`) : '–'} bpm <small className="muted">at minute {Math.floor(picked / 60)}</small></b></span>
            </>}
          </div>
          <Curve hr={hr} w={w} picked={picked} onPick={setPicked} />
        </div>
        <div className="hr-tiles">
          <div className="card"><span className="k">Average</span><span className="v tnum">{hr.avg}<small> bpm</small></span></div>
          <div className="card"><span className="k">Max</span><span className="v tnum">{hr.max}<small> bpm</small></span></div>
          <div className="card"><span className="k">Min</span><span className="v tnum">{heartMin(hr)}<small> bpm</small></span></div>
          <div className="card"><span className="k">Calories</span><span className="v tnum">{kcal === null ? '–' : fmtInt(kcal)}<small> kcal</small></span></div>
        </div>
        <div className="card card-pad"><p className="hr-eyebrow">Time in zones</p><ZoneRows seconds={zoneSeconds(hr, who.max)} max={who.max} /></div>
        {perExercise.length > 0 && (
          <div className="card card-pad">
            <p className="hr-eyebrow">Per exercise</p>
            {perExercise.map((e) => (
              <div key={e.exerciseId} className="hr-ex">
                <ExerciseThumb exercise={exercises.byId(e.exerciseId)} />
                <span className="ellipsis">{exerciseName(e.exerciseId)}</span>
                <span className="dot" style={{ background: zoneColor(zoneIndex(e.avg, who.max)) }} />
                <b className="tnum">{e.avg}</b><small className="muted">bpm</small>
              </div>
            ))}
          </div>
        )}
        <SourceLine source={hr.source} w={w} />
        <p className="small muted" style={{ margin: '4px 0 0' }}>Zones use an estimated maximum of {who.max} bpm (220 − age). Calories are an estimate from heart rate, weight and age.</p>
      </div>
    </>
  );
}
