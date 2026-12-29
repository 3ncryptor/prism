import type { StudentDetail, StudentJob } from "@/lib/services/studentDetailService";
import { campusDate } from "@/lib/format/campusTime";
import { FACT_NAMES } from "@/lib/results/words";

const jobs = (count: number): string => `${count} ${count === 1 ? "job" : "jobs"}`;

/** Where the student stands, in one sentence. */
export function headline({ mainReason, summary, placement }: Pick<StudentDetail, "mainReason" | "summary" | "placement">): string {
  switch (mainReason) {
    case "PLACED":
      return placement ? `Placed at ${placement.company} as ${placement.role}` : "Placed";
    case "SHORTLISTED":
      return `On the shortlist of ${jobs(summary.shortlisted)}`;
    case "NO_RESUME":
      return "Not on any shortlist, and no resume to match";
    case "NOT_MATCHED":
      return "Not matched with any job yet";
    default:
      return `On no shortlist in ${jobs(summary.jobs)}`;
  }
}

/** When, for how much, and where that was recorded. */
export function placementWords({ placedOn, lakhs, isByHand }: NonNullable<StudentDetail["placement"]>): string {
  const about = [placedOn && `Since ${campusDate(placedOn)}`, lakhs !== null && `${lakhs} lakh a year`].filter(Boolean).join(", ");
  return `${about ? `${about}. ` : ""}${isByHand ? "Recorded by hand." : "Recorded in the outcomes of the job."}`;
}

/** The reason that explains the most jobs. Null when the headline already says it. */
export function reasonWords({ mainReason, summary }: Pick<StudentDetail, "mainReason" | "summary">): string | null {
  switch (mainReason) {
    case "BLOCKED_BY_RULES": {
      const rules = summary.blocked.byRule.map(({ rule, jobs: count }) => `${FACT_NAMES[rule]} in ${count}`).join(", ");
      return `Mostly stopped by a rule: ${rules}.`;
    }
    case "LISTED_WITHOUT_PROOF":
      return "The resume names the skills, but shows no work that uses them.";
    case "SKILLS_NOT_SHOWN":
      return "The resume does not show the skills these jobs need most.";
    case "NEEDS_LOOK":
      return "Most results wait for you to settle them.";
    case "GOOD_BUT_NOT_CHOSEN":
      return "A good match, but not put on a shortlist.";
    case "NO_RESUME":
      return "Matching starts to include this student once a resume is uploaded and in use.";
    case "NOT_MATCHED":
      return "The next match of an open job includes this student.";
    default:
      return null;
  }
}

/** What stood in the way in one job. */
export function shortOf({ outcome, failed, missing }: Pick<StudentJob, "outcome" | "failed" | "missing">): string {
  if (outcome === "BLOCKED") return failed.join(". ") || "A rule";
  const [first, ...others] = missing.filter(({ level }) => level !== "NICE");
  if (!first) return "Nothing important";
  const what = first.answer === "LISTED" ? `${first.text} (only listed)` : first.text;
  return others.length > 0 ? `${what}, and ${others.length} more` : what;
}
