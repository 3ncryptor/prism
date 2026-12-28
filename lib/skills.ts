import skillFile from "@/ai/data/skills.json";

export interface SkillName {
  name: string;
  label: string;
}

/** Every skill Prism knows by name, for a picker. */
export const SKILLS: SkillName[] = skillFile.map(({ name, label }) => ({ name, label }));

const labels = new Map(SKILLS.map(({ name, label }) => [name, label]));

export const isKnownSkill = (name: string): boolean => labels.has(name);
export const skillLabel = (name: string): string => labels.get(name) ?? name;
