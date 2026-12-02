import { useEffect, useRef } from 'react';

/**
 * A scroll wheel (like a phone's time picker): the value in the middle band is the chosen one. Flick or drag to
 * scroll, tap a row to jump to it, arrow keys step one. Calls onChange once scrolling settles.
 */
export function WheelPicker<T extends number>({ values, value, label, format, onChange }: {
  values: readonly T[]; value: T; label: string; format: (v: T) => string; onChange: (v: T) => void;
}) {
  const ROW = 44;
  const ref = useRef<HTMLDivElement>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The nearest listed value (a value set elsewhere, e.g. 1:37 typed before, shows at its neighbour).
  const index = values.reduce((best, v, i) => (Math.abs(v - value) < Math.abs(values[best]! - value) ? i : best), 0);
  useEffect(() => {
    const el = ref.current;
    if (el && Math.round(el.scrollTop / ROW) !== index) el.scrollTo({ top: index * ROW, behavior: 'instant' as ScrollBehavior });
  }, [index]);
  useEffect(() => () => { if (settle.current) clearTimeout(settle.current); }, []);
  const onScroll = () => {
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const el = ref.current; if (!el) return;
      const i = Math.max(0, Math.min(values.length - 1, Math.round(el.scrollTop / ROW)));
      if (values[i] !== value) { onChange(values[i]!); navigator.vibrate?.(5); }
    }, 120);
  };
  const go = (i: number) => ref.current?.scrollTo({ top: Math.max(0, Math.min(values.length - 1, i)) * ROW, behavior: 'smooth' });
  return (
    <div className="wheel" role="spinbutton" tabIndex={0} aria-label={label} aria-valuetext={format(values[index]!)}
      onKeyDown={(e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); go(index + (e.key === 'ArrowDown' ? 1 : -1)); } }}>
      <div className="wheel-band" aria-hidden="true" />
      <div ref={ref} className="wheel-list no-scrollbar" onScroll={onScroll}>
        <div style={{ height: ROW * 2 }} aria-hidden="true" />
        {values.map((v, i) => (
          <button key={v} type="button" tabIndex={-1} className={`wheel-row tnum${i === index ? ' on' : ''}`} onClick={() => go(i)}>{format(v)}</button>
        ))}
        <div style={{ height: ROW * 2 }} aria-hidden="true" />
      </div>
    </div>
  );
}
