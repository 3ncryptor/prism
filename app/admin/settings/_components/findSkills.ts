import type { SkillRow } from "@/lib/services/skillService";

/** By name or by any other way to write it, so "k8s" finds Kubernetes. A name that starts with the words comes first. */
export function findSkills(skills: SkillRow[], search: string): SkillRow[] {
  const wanted = search.trim().toLowerCase();
  if (!wanted) return skills;
  const forms = ({ label, aliases }: SkillRow) => [label, ...aliases].map((form) => form.toLowerCase());
  const starts = (skill: SkillRow) => forms(skill).some((form) => form.startsWith(wanted));
  return skills
    .filter((skill) => forms(skill).some((form) => form.includes(wanted)))
    .toSorted((a, b) => Number(starts(b)) - Number(starts(a)));
}
