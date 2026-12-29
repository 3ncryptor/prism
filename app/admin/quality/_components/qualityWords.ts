import type { Problem, ProblemKind, QualityView } from "@/lib/services/qualityService";

const WORK_NAMES: Record<string, string> = {
  "resume.read": "Reading a resume",
  "resume.review": "Reviewing a resume",
  "jd.draft": "Drafting a checklist",
  "run.match": "Matching students with a job",
  extract: "Reading a document",
  judge: "Checking a result",
  assist: "Answering a question",
};

const KIND_WORDS: Record<ProblemKind, { what: string; then: string }> = {
  LIMIT: { what: "AI was busy, or its free limit was reached", then: "Prism tries again by itself" },
  NO_ANSWER: { what: "AI did not answer", then: "Prism tries again by itself" },
  REFUSED_ANSWER: { what: "An AI answer did not pass our checks", then: "It was not used" },
  NOT_READ: { what: "A resume could not be read", then: "The student sees why" },
  STOPPED: { what: "Work was stopped after several tries", then: "Start it again on its page" },
};

export const ROLE_NAMES: Record<string, string> = { extract: "Reading resumes and jobs", judge: "Second check", assist: "Ask Prism and reviews" };

export interface ProblemLine {
  what: string;
  then: string;
  work: string;
  count: number;
  lastSeen: Date;
}

/** One line for each kind of problem in each kind of work. The exact codes are in the log. */
export function groupProblems(problems: Problem[]): ProblemLine[] {
  const groups = Map.groupBy(problems, ({ kind, at }) => `${kind} ${at}`);
  return [...groups.values()].map((group) => ({
    ...KIND_WORDS[group[0].kind],
    work: WORK_NAMES[group[0].at] ?? group[0].at,
    count: group.reduce((sum, { count }) => sum + count, 0),
    lastSeen: new Date(Math.max(...group.map(({ lastSeen }) => lastSeen.getTime()))),
  }));
}

/** The answer first: does it work, and what waits? */
export function sayQuality({ aiService, usage, waiting }: QualityView): string {
  const count = waiting.reading.count + waiting.uploads.count;
  const queue = count === 0 ? "" : ` ${count} ${count === 1 ? "resume is" : "resumes are"} waiting to be read.`;
  if (aiService === "down") return `The AI service does not answer. Matching with rules still works.${queue}`;
  if (usage && usage.state !== "ON") return `AI is turned off. Everything else works.${queue}`;
  if (waiting.reading.pause?.reason === "LIMIT") return `Today's free AI requests are used up. Everything else works.${queue}`;
  return aiService === "degraded" ? `Prism works, but one part of the AI service has a problem.${queue}` : `Everything is working.${queue}`;
}

/** "4 minutes", for a time that is short enough to wait for. */
export function sayDuration(seconds: number): string {
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))} seconds`;
  return `${Math.round(seconds / 60)} minutes`;
}
