import { RESUME_ROLES, type ResumeRole } from "@/lib/config/resumeRoles";
import type { Verdict } from "@/lib/insights/explain";

export const VERDICT_WORDS: Record<Verdict, string> = { LIKELY: "Likely matters", UNCLEAR: "Unclear", NO: "No difference" };

/** One fact of the comparison as words. `label` is the name of a value, such as a company. */
export function factWords(fact: string, value: string, label: string | null): string {
  const [name, part] = fact.split(":");
  const isYes = value === "yes";
  switch (name) {
    case "BRANCH":
      return label ?? value;
    case "CGPA":
      return `CGPA ${(label ?? value).toLowerCase()}`;
    case "HAS_RESUME":
      return isYes ? "Has a resume" : "Has no resume";
    case "RESUME_ROLE":
      return `${isYes ? "Has" : "Has no"} ${RESUME_ROLES[part as ResumeRole] ?? part} resume`;
    case "LISTS_MORE_THAN_SHOWN":
      return isYes ? "Lists more skills than the work shows" : "Shows most listed skills in the work";
    case "JOB_ROLE":
      return `Sent for ${label ?? value}`;
    case "COMPANY":
      return `Sent to ${label ?? value}`;
    case "GROUP":
      return `${label ?? value} match`;
    case "CORE_ONLY_LISTED":
      return isYes ? "Lists a core skill, no work shows it" : "Work shows the core skills";
    default:
      return label ?? value;
  }
}
