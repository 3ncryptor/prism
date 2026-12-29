/** What each AI task is called on the screen. The names are those of the files in ai/prism/gateway/prompts. */
const TASKS: Record<string, { name: string; does: string }> = {
  resume_review: { name: "Resume review", does: "Tells a student which lines to fix" },
  assist: { name: "Ask Prism", does: "Answers your questions about results" },
  jd_extract: { name: "Criteria from a JD", does: "Drafts what a job asks for" },
  resume_skills: { name: "Reading skills", does: "Finds the skills in a resume" },
  role_questions: { name: "Role of a resume", does: "Suggests SDE, AI, Data, Product or Consulting" },
  jd_sort: { name: "Sorting a JD", does: "Finds which part of a JD says what" },
  jd_check: { name: "Checking a JD", does: "Looks for orders aimed at AI" },
  grade: { name: "Checking an answer", does: "Decides if an answer of Ask Prism may be shown" },
};
const ORDER = Object.keys(TASKS);

/** Why a part can't be edited, by the start of its heading. */
const REASONS: [string, string][] = [
  ["Input", "Stops orders hidden in a resume or JD"],
  ["Untrusted text", "Stops orders hidden in a resume or JD"],
  ["message_to_reader", "Catches a resume that talks to the AI"],
  ["Fairness", "Keeps gender, caste, region and health out"],
  ["unfair", "Keeps gender, caste, region and health out"],
  ["Never", "Stops scores, comparisons and made-up claims"],
  ["Facts", "Every claim needs a line behind it"],
  ["Tools", "It can read, and change nothing"],
];

export const nameOfTask = (id: string): string => TASKS[id]?.name ?? id;
export const purposeOfTask = (id: string): string => TASKS[id]?.does ?? "";
export const reasonFor = (heading: string): string | undefined => REASONS.find(([start]) => heading.startsWith(start))?.[1];

/** "message_to_reader: decide this first" as a person would write it. */
export const titleOfPart = (heading: string): string => {
  const plain = heading.replaceAll("_", " ");
  return plain ? plain[0].toUpperCase() + plain.slice(1) : "Instructions";
};

/** The ones the team can guide come first. */
export const inOrder = <T extends { id: string }>(tasks: T[]): T[] =>
  tasks.toSorted((a, b) => (ORDER.indexOf(a.id) + 1 || ORDER.length + 1) - (ORDER.indexOf(b.id) + 1 || ORDER.length + 1));
