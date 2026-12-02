import { useEffect, useMemo, useRef, useState } from 'react';
import { Star, Trash2, X } from 'lucide-react';
import type { Food, Meal, PortionUnit } from '../../domain/types';
import { allowedUnits, nutrientsFor } from '../../domain/nutrition';
import { Field, SelectField, Sheet } from '../../components/ui';
import { MEALS } from '../../data/selectors';
import { useDB } from '../../data/store';
import { foods } from '../../data/repositories';
import { fmtNum, fmtInt, parseDecimal } from '../../lib/format';
import { dishFood, parseDishId, PREP_LABEL, PREPS } from '../../domain/indianFoods';
import { useDishes } from '../../lib/indianFoods';

export const unitLabel = (food: Food, u: PortionUnit) => (u === 'serving' ? (food.servingLabel ? `Serving (${food.servingLabel})` : 'Serving') : u === 'g' ? 'Grams (g)' : 'Millilitres (ml)');

export function refText(f: Food): string {
  const ref = f.refUnit === 'serving' ? `per ${f.servingLabel ?? 'serving'}` : `per ${f.refAmount} ${f.refUnit}`;
  return `${fmtInt(f.kcal)} kcal ${ref}`;
}

/** Share of macro energy (protein and carbs 4 kcal/g, fat 9), in percent. */
function macroShare(n: { protein: number; carbs: number; fat: number }) {
  const p = n.protein * 4, c = n.carbs * 4, f = n.fat * 9, sum = p + c + f || 1;
  return { protein: (p / sum) * 100, carbs: (c / sum) * 100, fat: (f / sum) * 100 };
}

export function PortionEditor({
  open, onClose, food, initial, onSubmit, onDelete, submitLabel, onServingWeight, onFood,
}: {
  open: boolean;
  onClose: () => void;
  food: Food | null;
  initial: { amount: number; unit: PortionUnit; meal: Meal } | null;
  onSubmit: (v: { amount: number; unit: PortionUnit; meal: Meal }) => void;
  onDelete?: () => void;
  submitLabel: string;
  /** Saves what one serving weighs, which makes both servings and grams available. */
  onServingWeight?: (weight: number) => void;
  /** An Indian dish: switch to its home / restaurant / dhaba version (same amount of its unit). */
  onFood?: (food: Food) => void;
}) {
  const dishData = useDishes();
  const favs = useDB((d) => d.favouriteFoodIds);
  const energyUnit = useDB((d) => d.settings.energyUnit);
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState<PortionUnit>('g');
  const [meal, setMeal] = useState<Meal>('breakfast');
  const [tried, setTried] = useState(false);
  const [pendingUnit, setPendingUnit] = useState<PortionUnit | null>(null);
  const [weightDraft, setWeightDraft] = useState('');
  useEffect(() => { if (!pendingUnit) setWeightDraft(food?.servingSize ? String(food.servingSize) : ''); }, [food?.servingSize, pendingUnit, open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Switching an Indian dish between home / restaurant / dhaba keeps the amount and meal already chosen.
  const lastDish = useRef<string | null>(null);
  useEffect(() => {
    if (!open || !food || !initial) { lastDish.current = null; return; }
    const slug = parseDishId(food.id)?.slug ?? null, sameDish = slug !== null && slug === lastDish.current;
    lastDish.current = slug;
    if (sameDish) return;
    setAmount(String(initial.amount));
    setUnit(initial.unit);
    setMeal(initial.meal);
    setTried(false);
    setPendingUnit(null);
  }, [open, food?.id, initial?.amount, initial?.unit, initial?.meal]); // eslint-disable-line react-hooks/exhaustive-deps

  const n = parseDecimal(amount);
  const err = n === null ? 'Enter an amount.' : n <= 0 ? 'Amount must be more than 0.' : n > 5000 ? 'That amount looks too large.' : null;
  const nut = useMemo(() => (food && n && n > 0 ? nutrientsFor(food, n, unit) : null), [food, n, unit]);
  if (!food) return null;
  const units = allowedUnits(food);
  // Weight unit a serving is measured in: grams for per-serving foods, otherwise the food's own unit.
  const weightUnit = food.refUnit === 'serving' ? 'g' : food.refUnit;
  // Both units are always offered; the missing one asks for the serving weight when chosen.
  const both: PortionUnit[] = onServingWeight && units.length === 1 ? [...units, food.refUnit === 'serving' ? 'g' : 'serving'] : units;
  const offered = [...both].sort((a, b) => Number(a === 'serving') - Number(b === 'serving')); // grams (or ml) first
  const isFav = favs.includes(food.id);
  const eMul = energyUnit === 'kJ' ? 4.184 : 1;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={food.name}
      headerActions={
        <button className="icon-btn" aria-pressed={isFav} aria-label={isFav ? 'Remove from favourites' : 'Add to favourites'} onClick={() => foods.toggleFavourite(food.id, food)}>
          <Star fill={isFav ? 'var(--pr)' : 'none'} color={isFav ? 'var(--pr-text)' : 'currentColor'} />
        </button>
      }
      footer={
        <>
          {onDelete && <button className="btn btn-danger" style={{ flex: 'none' }} aria-label="Delete entry" onClick={onDelete}><Trash2 /></button>}
          <button className="btn btn-primary" onClick={() => {
            setTried(true);
            if (err || n === null) return;
            onSubmit({ amount: n, unit, meal });
          }}>{submitLabel}</button>
        </>
      }
    >
      <div className="stack">
        <div className="small muted">{food.brand ?? (food.origin === 'custom' ? 'My food' : 'Generic')} · {refText(food)}</div>
        {(() => {
          // Indian dish: where it was made changes the recipe and the serving (restaurant food is richer).
          const id = parseDishId(food.id), dish = id && dishData?.dishes.find((d) => d.slug === id.slug);
          const preps = dish ? PREPS.filter((p) => dish.versions[p]) : [];
          if (!dish || !id || !onFood || preps.length < 2) return null;
          return <div className="prep-chips" role="group" aria-label="Where it was made">
            {preps.map((p) => <button key={p} type="button" className="chip" aria-pressed={p === id.prep} onClick={() => { const f = dishFood(dish, p); if (f && p !== id.prep) onFood(f); }}>{PREP_LABEL[p]}</button>)}
          </div>;
        })()}
        <div className="input-group">
          <Field label="Amount" htmlFor="pe-amount" error={tried ? err : null}>
            <input id="pe-amount" className="input tnum" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={tried && !!err} data-autofocus onFocus={(e) => e.target.select()} />
          </Field>
          <SelectField
            label="Unit"
            value={unit}
            options={offered.map((u) => ({ value: u, label: u === 'serving' ? (parseDishId(food.id) && food.servingLabel ? food.servingLabel : 'serving') : u, hint: u === 'serving' && food.servingSize ? `1 ${food.servingLabel ?? 'serving'} = ${fmtNum(food.servingSize, 1)} ${weightUnit}` : unitLabel(food, u) }))}
            onChange={(u) => {
              if (u === unit) return setPendingUnit(null);
              // The other unit needs to know what one serving weighs first: ask right here, once.
              if (!units.includes(u)) { setWeightDraft(''); return setPendingUnit(u); }
              setPendingUnit(null);
              // Keep the same quantity of food when switching unit.
              if (n && food.servingSize) {
                const next = u === 'serving' ? n / food.servingSize : n * food.servingSize;
                setAmount(String(Math.round(next * 100) / 100));
              }
              setUnit(u);
            }}
          />
        </div>
        {onServingWeight && (pendingUnit || (unit === 'serving' && food.servingSize)) && (() => {
          // Shown when switching to the unit that needs a serving weight, and whenever servings are used,
          // so the weight of a serving can be changed (servings differ between people and meals).
          const w = parseDecimal(weightDraft);
          const wErr = w === null || w <= 0 ? 'Enter a weight.' : w > 5000 ? 'That looks too large.' : null;
          const changed = !!pendingUnit || w !== food.servingSize;
          const save = () => {
            if (!w || wErr) return;
            onServingWeight(w);
            if (pendingUnit) {
              // Same quantity of food in the new unit.
              if (n) setAmount(String(Math.round((pendingUnit === 'serving' ? n / w : n * w) * 100) / 100));
              setUnit(pendingUnit);
              setPendingUnit(null);
            }
          };
          return (
            <div className="serving-weight-edit">
              <label htmlFor="pe-serving">1 {food.servingLabel ?? 'serving'} =</label>
              <input id="pe-serving" className="input tnum" inputMode="decimal" value={weightDraft} onChange={(e) => setWeightDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} autoFocus={!!pendingUnit} />
              <span>{weightUnit}</span>
              {changed && <button type="button" className="btn btn-primary btn-sm" disabled={!!wErr} onClick={save}>Save</button>}
              {pendingUnit && <button type="button" className="icon-btn" aria-label="Keep the current unit" onClick={() => setPendingUnit(null)}><X /></button>}
            </div>
          );
        })()}
        <div className="field">
          <span className="label" id="pe-meal">Meal</span>
          <div className="meal-choice" role="group" aria-labelledby="pe-meal">
            {MEALS.map((m) => <button key={m.id} type="button" aria-pressed={meal === m.id} onClick={() => setMeal(m.id)}>{m.label}</button>)}
          </div>
        </div>
        <div className="portion-nutrition" aria-live="polite">
          <div className="portion-ring" style={{ ['--p' as string]: nut ? `${macroShare(nut).protein}` : '0', ['--c' as string]: nut ? `${macroShare(nut).carbs}` : '0' }}>
            <div className="portion-ring-inner"><b className="tnum">{nut ? fmtInt(nut.kcal * eMul) : '—'}</b><span>{energyUnit}</span></div>
          </div>
          <div className="portion-macros">
            {([['Protein', nut?.protein, 'var(--protein)', nut ? macroShare(nut).protein : null], ['Carbs', nut?.carbs, 'var(--carbs)', nut ? macroShare(nut).carbs : null], ['Fat', nut?.fat, 'var(--fat)', nut ? macroShare(nut).fat : null], ['Fibre', nut?.fibre, 'var(--fibre)', null]] as const).map(([k, v, color, pct]) => (
              <div key={k}><i style={{ background: color }} /><span className="grow">{k}</span><b className="tnum">{v == null ? '—' : `${fmtNum(v, 1)} g`}</b><small className="tnum">{pct == null ? '' : `${Math.round(pct)}%`}</small></div>
            ))}
          </div>
        </div>
        {nut && (
          <div className="portion-extra">
            {([['Sugars', nut.sugars], ['Saturates', nut.saturates], ['Salt', nut.salt]] as const).map(([k, v]) => (
              <div key={k} className="kv"><span className="k">{k}</span><span className="v tnum">{v === null ? <span className="muted" title="Not on the label">—</span> : `${fmtNum(v, 1)} g`}</span></div>
            ))}
          </div>
        )}
        {food.ingredients && <div className="small muted"><span className="strong">Ingredients/allergens:</span> {food.ingredients}</div>}
      </div>
    </Sheet>
  );
}
