interface MeterProps {
  label: string;
  value: number;
  max: number;
}

const ALMOST_EMPTY = 0.2;

/** How much is left of something. The number must stand beside it. */
export function Meter({ label, value, max }: MeterProps) {
  const part = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className="my-1 h-2 overflow-hidden rounded-full bg-press"
    >
      <div className={`h-full rounded-full ${part < ALMOST_EMPTY ? "bg-data-wait" : "bg-data-2"}`} style={{ width: `${100 * part}%` }} />
    </div>
  );
}
