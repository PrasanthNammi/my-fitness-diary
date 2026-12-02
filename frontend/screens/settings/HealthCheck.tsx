import { Check, Minus } from 'lucide-react';
import type { CheckSession, HealthCheck } from '../../lib/health';
import { fmtInt } from '../../lib/format';
import { doubleSaved } from '../../domain/healthCheck';

/** What a workout from Health Connect carries, as chips (✓ when there). */
const CARRIES: [keyof CheckSession, string][] = [['heartSamples', 'Heart rate'], ['distance', 'Distance'], ['speed', 'Speed'], ['cadence', 'Cadence'], ['elevation', 'Elevation'], ['calories', 'Calories'], ['vo2max', 'VO₂ max'], ['laps', 'Laps'], ['power', 'Power']];

const when = (s: CheckSession) => {
  const d = new Date(s.start);
  return `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} · ${Math.round((s.end - s.start) / 60000)} min`;
};

/** Settings → Health & devices → What's in Health Connect: the last 7 days by kind and app, and each workout. */
export function HealthCheckView({ r }: { r: HealthCheck }) {
  const twice = doubleSaved(r.sessions);
  const has = r.kinds.filter((k) => (k.count ?? 0) > 0), empty = r.kinds.filter((k) => k.allowed && !k.count), denied = r.kinds.filter((k) => !k.allowed);
  return (
    <div className="hc-check">
      <p className="hd-eyebrow">Workouts · last {r.days} days</p>
      {twice.map(([a, b], i) => <p key={i} className="hc-twice small">Saved twice: {when(a)} by {a.app} and {b.app}. Turn off saving workouts in one of them.</p>)}
      {r.sessions.length === 0 ? <p className="small muted">None</p> : r.sessions.map((s, i) => (
        <div key={i} className="hc-session">
          <div className="hc-row"><b className="grow">{s.title || s.type}</b><span className="hc-app">{s.app}</span></div>
          <div className="small muted tnum">{s.title ? `${s.type} · ` : ''}{when(s)}</div>
          <div className="hc-chips">
            {CARRIES.map(([k, label]) => { const n = Number(s[k]) || 0; return <span key={k} className={`hc-chip${n ? ' on' : ''}`}>{n ? <Check aria-hidden="true" /> : <Minus aria-hidden="true" />}{label}{k === 'heartSamples' && n ? <small className="tnum">{fmtInt(n)}</small> : k === 'laps' && n ? <small className="tnum">{n}</small> : null}</span>; })}
            <span className={`hc-chip${s.route !== 'no' ? ' on' : ''}`}>{s.route !== 'no' ? <Check aria-hidden="true" /> : <Minus aria-hidden="true" />}Route</span>
          </div>
        </div>
      ))}
      <p className="hd-eyebrow">Data · last {r.days} days</p>
      <ul className="hc-kinds">
        {has.map((k) => (
          <li key={k.kind}><span className="grow">{k.kind}</span><span className="hc-apps">{Object.entries(k.apps ?? {}).map(([app, n]) => <span key={app} className="hc-app">{app} <small className="tnum">{fmtInt(n)}</small></span>)}</span></li>
        ))}
      </ul>
      {empty.length > 0 && <><p className="hd-eyebrow">Nothing in {r.days} days</p><p className="small muted">{empty.map((k) => k.kind).join(' · ')}</p></>}
      {denied.length > 0 && <><p className="hd-eyebrow">Not allowed</p><p className="small muted">{denied.map((k) => k.kind).join(' · ')}</p></>}
    </div>
  );
}
