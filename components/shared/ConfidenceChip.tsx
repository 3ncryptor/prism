import { Status } from "@/components/ui/Status";
import { CONFIDENCE_NAMES, type Confidence } from "@/lib/results/words";

const LOOKS = {
  HIGH: { tone: "good", icon: "tick" },
  MEDIUM: { tone: "warning", icon: "half" },
  LOW: { tone: "quiet", icon: "empty" },
} as const;

/** How sure Prism is of a result. It says nothing about the student. */
export function ConfidenceChip({ level }: { level: Confidence }) {
  return <Status {...LOOKS[level]}>{CONFIDENCE_NAMES[level]}</Status>;
}
