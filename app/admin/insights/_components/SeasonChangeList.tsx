import { sayPoints } from "@/app/admin/insights/_components/overviewWords";
import type { SeasonChange } from "@/lib/insights/seasonChange";

/** Two causes that need opposite actions: another mix of branches, or the same branches doing better or worse. */
export function SeasonChangeList({ change: { mix, rate, parts } }: { change: SeasonChange }) {
  const largest = parts.toSorted((a, b) => Math.abs(b.rate) - Math.abs(a.rate)).slice(0, 3);
  const rows = [
    { key: "mix", name: "Different sizes of the branches", points: mix },
    { key: "rate", name: "The same branches placed more or less often", points: rate },
    ...largest.map(({ branch, rate: points }) => ({ key: branch, name: branch === "UNKNOWN" ? "No branch" : branch, points })),
  ];
  return (
    <ul className="mt-4">
      {rows.map(({ key, name, points }, index) => (
        <li key={key} className={`flex justify-between gap-4 border-b border-line py-2 ${index > 1 ? "pl-4 text-soft" : ""}`}>
          <span>{name}</span>
          <span className="tabular-nums">{sayPoints(points)}</span>
        </li>
      ))}
    </ul>
  );
}
