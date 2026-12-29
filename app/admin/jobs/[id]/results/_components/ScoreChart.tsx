import { GROUP_COLORS } from "@/components/shared/groupColors";
import { GROUPS } from "@/lib/schemas/run";
import type { TunePreview } from "@/lib/services/tuneService";

const WIDTH = 260;
const BASE = 66;
const TALLEST = 56;

/** How many students have which score, and where Good and Strong start. */
export function ScoreChart({ scores, tuning: { good, strong } }: Pick<TunePreview, "scores" | "tuning">) {
  const totals = scores.map((step) => GROUPS.reduce((sum, group) => sum + (step[group] ?? 0), 0));
  const most = Math.max(...totals, 1);
  const width = WIDTH / scores.length;
  const at = (score: number) => (score / 100) * WIDTH;
  const students = totals.reduce((sum, total) => sum + total, 0);

  return (
    <svg
      viewBox={`0 0 ${WIDTH} 84`}
      role="img"
      aria-label={`Scores of ${students} students. Good starts at ${good}, Strong at ${strong}.`}
      className="mt-4 w-full"
    >
      <line x1={0} x2={WIDTH} y1={BASE} y2={BASE} className="stroke-line-strong" />
      {scores.map((step, index) => {
        let y = BASE;
        return GROUPS.map((group) => {
          const height = ((step[group] ?? 0) / most) * TALLEST;
          if (!height) return null;
          y -= height;
          return (
            <rect
              key={`${index}-${group}`}
              x={index * width + 1}
              y={y}
              width={width - 2}
              height={Math.max(1, height - 1)}
              rx={1.5}
              style={{ fill: GROUP_COLORS[group] }}
            />
          );
        });
      })}
      {(
        [
          ["Good", good, "end", -4],
          ["Strong", strong, "start", 4],
        ] as const
      ).map(([name, score, anchor, gap]) => (
        <g key={name}>
          <line x1={at(score)} x2={at(score)} y1={2} y2={BASE} strokeDasharray="3 3" className="stroke-ink" />
          <text x={at(score) + gap} y={80} textAnchor={anchor} className="fill-soft text-small">
            {name} {score}
          </text>
        </g>
      ))}
    </svg>
  );
}
