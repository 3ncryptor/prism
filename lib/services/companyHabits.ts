import type { Checklist } from "@/lib/schemas/checklist";
import { skillLabel } from "@/lib/skills";

/** What a company asks for again and again. */
export interface CompanyHabits {
  jobs: number;
  /** Skills asked for in at least two jobs, the most frequent first. */
  skills: { inJobs: number; labels: string[] }[];
  /** Null when no job has a cutoff. */
  cgpa: { lowest: number; highest: number } | null;
}

const MIN_JOBS = 2;
const MAX_SKILLS = 6;

/** Null under two jobs, because one job shows no habit. */
export function findHabits(checklists: Pick<Checklist, "items" | "rules">[]): CompanyHabits | null {
  const written = checklists.filter(({ items }) => items.length > 0);
  if (written.length < MIN_JOBS) return null;

  const asked = written.flatMap(({ items }) => [...new Set(items.flatMap(({ skills }) => skills))]);
  const counted = [...new Set(asked)]
    .map((name) => ({ label: skillLabel(name), inJobs: asked.filter((other) => other === name).length }))
    .filter(({ inJobs }) => inJobs >= MIN_JOBS)
    .sort((a, b) => b.inJobs - a.inJobs || a.label.localeCompare(b.label))
    .slice(0, MAX_SKILLS);
  const cutoffs = written.flatMap(({ rules }) => rules.flatMap((rule) => (rule.type === "MIN_CGPA" ? [rule.value] : [])));

  return {
    jobs: written.length,
    skills: [...new Set(counted.map(({ inJobs }) => inJobs))].map((inJobs) => ({
      inJobs,
      labels: counted.filter((skill) => skill.inJobs === inJobs).map(({ label }) => label),
    })),
    cgpa: cutoffs.length > 0 ? { lowest: Math.min(...cutoffs), highest: Math.max(...cutoffs) } : null,
  };
}
