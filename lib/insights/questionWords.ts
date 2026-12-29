import { ALLOWED, type Measure, type Show, type Split } from "@/lib/insights/measures";
import { questionSchema, type InsightFilter, type Question } from "@/lib/schemas/insights";

export const MEASURE_WORDS: Record<Measure, string> = {
  STUDENTS: "Students",
  RESULTS: "Job results",
  ENTRIES: "Shortlist entries",
  OFFERS: "Offers",
};
export const SHOW_WORDS: Record<Show, string> = {
  ALL: "How many",
  RESUME_READY: "With a resume ready",
  ELIGIBLE: "Eligible for a job",
  SHORTLISTED: "Shortlisted",
  INTERVIEWED: "Interviewed",
  PLACED: "Placed",
  GOOD_MATCH: "Strong or Good, of the eligible",
  SENT: "Sent",
  OFFER: "With an offer",
  ACCEPTED: "Accepted",
};
export const SPLIT_WORDS: Record<Split, string> = {
  BRANCH: "Branch",
  CGPA: "CGPA",
  ROLE: "Role",
  COMPANY: "Company",
  JOB: "Job",
  GROUP: "Prism's group",
  SKILL: "Skill shown in work",
  STAGE: "Stage",
  REASON: "Reason",
  MONTH: "Month",
};

type Params = Record<string, string | string[] | undefined>;
const FIRST: Pick<Question, "measure" | "show" | "rows" | "columns"> = { measure: "STUDENTS", show: "PLACED", rows: "BRANCH", columns: "CGPA" };

/** The question in an address. A choice that makes no sense for what is counted falls back to one that does. */
export function readQuestion(params: Params, filter: InsightFilter): Question {
  const hasResume = params.resume === "yes" ? true : params.resume === "no" ? false : undefined;
  const asked = params.measure ? { ...params, columns: params.columns || null } : FIRST;
  const parsed = questionSchema.safeParse({ ...asked, ...filter, hasResume });
  return parsed.success ? parsed.data : questionSchema.parse({ ...FIRST, ...filter, hasResume });
}

/** The part of the address that `readQuestion` reads. */
export const toParams = ({ measure, show, rows, columns, hasResume }: Question): Record<string, string | undefined> => ({
  measure,
  show,
  rows,
  columns: columns ?? undefined,
  resume: hasResume === undefined ? undefined : hasResume ? "yes" : "no",
});

/** Keeps what still fits after another thing is counted. */
export function changeMeasure(question: Question, measure: Measure): Question {
  const { shows, splits } = ALLOWED[measure];
  const rows = splits.includes(question.rows) ? question.rows : splits[0];
  const columns = question.columns && splits.includes(question.columns) && question.columns !== rows ? question.columns : null;
  return { ...question, measure, rows, columns, show: shows.includes(question.show) ? question.show : "ALL" };
}

/** "branch", but "CGPA" and "Prism's group". */
const inSentence = (split: Split) => (split === "CGPA" || split === "GROUP" ? SPLIT_WORDS[split] : SPLIT_WORDS[split].toLowerCase());

export function sayQuestion({ measure, show, rows, columns }: Question): string {
  const what = show === "ALL" ? MEASURE_WORDS[measure] : `${MEASURE_WORDS[measure]}: ${SHOW_WORDS[show].toLowerCase()}`;
  return `${what}, by ${inSentence(rows)}${columns ? ` and ${inSentence(columns)}` : ""}`;
}
