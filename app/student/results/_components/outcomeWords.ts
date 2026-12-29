import type { ComponentProps } from "react";
import type { Status } from "@/components/ui/Status";
import type { StudentJobResult } from "@/lib/services/studentResultService";
import type { Outcome } from "@/lib/services/studentResult";

type Look = Pick<ComponentProps<typeof Status>, "tone" | "icon"> & { words: string };

const OUTCOMES: Record<Outcome, Look> = {
  STRONG: { tone: "good", words: "Strong match" },
  GOOD: { tone: "good", words: "Good match" },
  PARTIAL: { tone: "warning", words: "Partial match" },
  FEW: { tone: "quiet", words: "Not a close match" },
  CHECKING: { tone: "quiet", icon: "clock", words: "The placement team is checking this one" },
  NOT_ELIGIBLE: { tone: "quiet", words: "Could not apply" },
};

/** The answer in a few words. Being on the list or not says more than the match. */
export function sayOutcome({ own, shortlist }: Pick<StudentJobResult, "own" | "shortlist">): Look {
  if (shortlist?.isOn) return { tone: "good", words: "You're shortlisted" };
  if (own?.outcome === "NOT_ELIGIBLE" || own?.outcome === "CHECKING") return OUTCOMES[own.outcome];
  if (!own) return { tone: "quiet", words: "Not matched" };
  if (shortlist) return { tone: "quiet", words: "Not on this list" };
  return OUTCOMES[own.outcome];
}

/** The match itself, for the page of one result. */
export const sayMatch = (outcome: Outcome): string => OUTCOMES[outcome].words;
