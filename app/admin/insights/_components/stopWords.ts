import type { Stop } from "@/lib/insights/leftBehind";

/** What stopped a student first, and who can do something about it. */
export const STOP_WORDS: Record<Stop, { name: string; who: string }> = {
  NO_RESUME: { name: "No resume uploaded", who: "Student: remind them" },
  NOT_COMPARED: { name: "Never compared with a job", who: "You: match the open jobs again" },
  NO_RULE_MET: { name: "Never met a cutoff", who: "Company: ask for less" },
  ONLY_LISTED: { name: "Skill only listed, no work shows it", who: "Student: rewrite the resume" },
  SKILL_MISSING: { name: "A core skill is missing", who: "Training" },
  RANKED_BELOW: { name: "Good match, ranked just below", who: "You: take a second look" },
  NEEDS_LOOK: { name: "Needs a look, never settled", who: "You: settle them" },
};
/** What the placement team can do itself, today. */
export const IS_OURS: ReadonlySet<Stop> = new Set(["NOT_COMPARED", "RANKED_BELOW", "NEEDS_LOOK"]);
