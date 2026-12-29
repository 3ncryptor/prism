import { TUNING_LIMITS, type Tuning } from "@/lib/schemas/tuning";

const percent = (value: number) => `${Math.round(value * 100)}%`;
const plain = (value: number) => String(value);

/** The numbers of ai/prism/models/settings.py, by what they do. */
export const TUNERS = [
  { key: "good", label: "Good starts at", hint: "Lower it, and more students come in.", step: 1, show: plain },
  { key: "strong", label: "Strong starts at", hint: "Only the order at the top changes.", step: 1, show: plain },
  { key: "goodCoreMisses", label: "Core items a Good student may miss", hint: "0 means every core item must be shown.", step: 1, show: plain },
  { key: "listed", label: "A skill that is only listed counts", hint: "Raise it for students who write short resumes.", step: 0.05, show: percent },
  { key: "nice", label: "Good-to-have items count", hint: "The rest of the score comes from the must-haves.", step: 0.05, show: percent },
] as const satisfies readonly { key: keyof Tuning; label: string; hint: string; step: number; show: (value: number) => string }[];

/** Balanced is what every job starts from, so it comes from the server. */
export const presets = (usual: Tuning): { name: string; tuning: Tuning }[] => [
  { name: "Strict", tuning: { good: 65, strong: 80, goodCoreMisses: 0, listed: 0.25, nice: 0.2 } },
  { name: "Balanced", tuning: usual },
  { name: "Wide net", tuning: { good: 45, strong: 75, goodCoreMisses: 2, listed: 0.5, nice: 0.2 } },
];

export const isSame = (a: Tuning, b: Tuning): boolean => TUNERS.every(({ key }) => Math.abs(a[key] - b[key]) < 0.001);

/** Strong has to start above Good, so the other one gives way. */
export function change(tuning: Tuning, key: keyof Tuning, value: number): Tuning {
  const next = { ...tuning, [key]: value };
  if (next.strong > next.good) return next;
  return key === "good"
    ? { ...next, strong: Math.min(value + 1, TUNING_LIMITS.strong.max) }
    : { ...next, good: Math.max(value - 1, TUNING_LIMITS.good.min) };
}
