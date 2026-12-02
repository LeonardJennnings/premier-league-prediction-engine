"use client";

/**
 * Peek metric. The first paint is the real figure, so a static page
 * and a reader with scripts off do not see a zero.
 */

type Props = {
  value: number | null;
  label: string;
  decimals?: number;
  of?: number | null;
};

export default function CountedStat({ value, label, decimals = 0, of = null }: Props) {
  const display = value;

  const formatted =
    display == null
      ? "—"
      : of != null
        ? `${Math.round(display)} of ${of}`
        : decimals > 0
          ? display.toFixed(decimals)
          : String(Math.round(display));

  return (
    <div className="stat">
      <strong className="nums">{formatted}</strong>
      <span>{label}</span>
      <style>{`
        .stat strong {
          display: block;
          font-size: 1.85rem;
          font-weight: 700;
          letter-spacing: -0.03em;
          font-variant-numeric: tabular-nums;
          line-height: 1.1;
          font-family: var(--font-sans);
        }
        .stat span {
          display: block;
          margin-top: 6px;
          max-width: 16em;
          font-size: 1.02rem;
          line-height: 1.35;
          color: var(--ink-soft);
        }
      `}</style>
    </div>
  );
}
