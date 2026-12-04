// Tapping a set-table heading: one line on what the column is. The weight and distance headings also pick the unit
// for this exercise in this workout or routine (Default follows the setting or the exercise; a routine's choice
// carries into its workouts).
import { Check } from 'lucide-react';
import { Sheet } from '../../components/ui';
import { DISTANCE_NAME, DISTANCE_UNITS, type DistanceUnit } from '../../domain/distance';
import type { TrackingMode } from '../../domain/types';
import type { Field } from '../../domain/training';

export type Column = 'set' | 'previous' | 'done' | Field;

const TITLE: Record<Column, string> = { set: 'Set', previous: 'Previous', done: 'Done', weightKg: 'Weight', reps: 'Reps', timeSec: 'Time', distanceKm: 'Distance', floors: 'Floors', steps: 'Steps' };

/** One short line per column. */
export function columnInfo(c: Column, tracking: TrackingMode): string {
  switch (c) {
    case 'set': return 'Tap a set number to mark it warm-up, drop or failure.';
    case 'previous': return 'This set last time. Tap it to copy.';
    case 'done': return 'Tick a set when it’s done. Your rest starts.';
    case 'weightKg': return tracking === 'weighted_bodyweight' ? 'Weight added to your body weight.' : tracking === 'assisted_bodyweight' ? 'Weight the machine takes off.' : 'Weight lifted in this set.';
    case 'reps': return 'Repetitions in this set.';
    case 'timeSec': return 'How long the set took.';
    case 'distanceKm': return 'Distance in this set.';
    case 'floors': return 'Floors climbed.';
    case 'steps': return 'Steps taken.';
  }
}

export function ColumnSheet({ column, tracking, onClose, unit, defaultUnit, onUnit, weight, defaultWeight, onWeight }: {
  column: Column | null; tracking: TrackingMode; onClose: () => void;
  /** The distance column: the unit chosen here (undefined: Default) and the exercise's default. */
  unit?: DistanceUnit; defaultUnit: DistanceUnit; onUnit: (u: DistanceUnit | undefined) => void;
  /** The weight column: the same, with the person's setting as Default. */
  weight?: 'kg' | 'lb'; defaultWeight: 'kg' | 'lb'; onWeight: (u: 'kg' | 'lb' | undefined) => void;
}) {
  const pick = (u: DistanceUnit | undefined) => { onUnit(u); onClose(); };
  const pickWeight = (u: 'kg' | 'lb' | undefined) => { onWeight(u); onClose(); };
  return (
    <Sheet open={column !== null} onClose={onClose} title={column ? TITLE[column] : ''}>
      {column && <p className="muted col-info">{columnInfo(column, tracking)}</p>}
      {column === 'weightKg' && (
        <div className="option-list" role="radiogroup" aria-label="Weight unit">
          {([undefined, 'kg', 'lb'] as const).map((u) => (
            <button key={u ?? 'default'} role="radio" aria-checked={u === weight} className="option" onClick={() => pickWeight(u)}>
              <span className="strong">{u ? u : `Default (${defaultWeight})`}</span>
              <span className="muted small grow-end">{u === 'kg' ? 'kilograms' : u === 'lb' ? 'pounds' : ''}</span>
              {u === weight && <Check className="check" />}
            </button>
          ))}
        </div>
      )}
      {column === 'distanceKm' && (
        <div className="option-list" role="radiogroup" aria-label="Distance unit">
          {[undefined, ...DISTANCE_UNITS].map((u) => (
            <button key={u ?? 'default'} role="radio" aria-checked={u === unit} className="option" onClick={() => pick(u)}>
              <span className="strong">{u ? u : `Default (${defaultUnit})`}</span>
              <span className="muted small grow-end">{u ? DISTANCE_NAME[u] : ''}</span>
              {u === unit && <Check className="check" />}
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}
