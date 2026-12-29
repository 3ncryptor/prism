import type { ChecklistItem } from "@/lib/schemas/checklist";
import type { Season } from "@/lib/schemas/insights";
import type { ResumeRole } from "@/lib/schemas/resume";
import type { Group } from "@/lib/schemas/run";
import type { ShortlistEntry } from "@/lib/schemas/shortlist";

/** One season as Insights reads it, after the filters. Every figure is counted from these records. */
export interface SeasonRecords {
  season: Season;
  students: SeasonStudent[];
  jobs: SeasonJob[];
  results: SeasonResult[];
  entries: SeasonEntry[];
}

export interface SeasonStudent {
  id: string;
  name: string;
  email: string;
  branch: string | null;
  cgpa: number | null;
  /** The roles of the resumes in use. Empty without one. */
  roles: ResumeRole[];
  /**
   * Available for placement, or already placed. Someone who turned it off after accepting an offer
   * must not fall out of the share of placed students.
   */
  isCounted: boolean;
  /** When they were placed in a job found outside Prism. Left out when a filter asks for certain jobs. */
  placedByHandOn?: Date;
  /** Set together with `placedByHandOn`. */
  foundOutside?: { company: string; lakhs: number | null };
}

export interface SeasonJob {
  id: string;
  title: string;
  companyId: string;
  company: string;
  role: ResumeRole;
  createdAt: Date;
  /** The newest finished run. Null when there is none. */
  runId: string | null;
  usesAi: boolean;
  /** The checklist of that run, or the newest one. */
  items: Pick<ChecklistItem, "id" | "kind" | "core" | "skills" | "anyOf">[];
}

/** One student in the newest finished run of one job. */
export interface SeasonResult {
  studentId: string;
  jobId: string;
  group: Group;
  score: number | null;
  position: number | null;
}

export type SeasonEntry = Pick<ShortlistEntry, "studentId" | "jobId" | "stage" | "stoppedBy" | "stageDates" | "sentGroup" | "lakhs" | "createdAt"> & { id: string };

export const countedStudents = ({ students }: Pick<SeasonRecords, "students">): SeasonStudent[] => students.filter(({ isCounted }) => isCounted);

export const UNKNOWN = "UNKNOWN";
