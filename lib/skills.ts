import skillFile from "@/ai/data/skills.json";
import type { AddedSkills } from "@/lib/schemas/skill";

export interface SkillName {
  name: string;
  label: string;
}

export interface Skill extends SkillName {
  aliases: string[];
  implies: string[];
}

/** The skills that ship with Prism. `getSkills` in skillService.ts adds what officers added. */
export const SHIPPED_SKILLS: Skill[] = skillFile.map(({ name, label, aliases, implies }) => ({ name, label, aliases, implies }));

/** Every shipped skill by name, for a picker. */
export const SKILLS: SkillName[] = SHIPPED_SKILLS.map(({ name, label }) => ({ name, label }));

/** "Next-JS" and "next  js" are the same. As `skill_key` in ai/prism/documents/skills.py. */
export const skillKey = (written: string): string => written.trim().toLowerCase().replace(/[\s-]+/g, " ");

/** The shipped list plus the additions. The shipped list wins, as in ai/prism/documents/added_skills.py. */
export function mergeSkills(added: Pick<AddedSkills, "skills" | "aliases">, shipped: Skill[] = SHIPPED_SKILLS): Skill[] {
  const taken = writtenForms(shipped);
  const isFree = (alias: string) => !taken.has(skillKey(alias));
  const extra = added.aliases.filter(({ alias }) => isFree(alias));
  const skills = added.skills
    .filter(({ name }) => isFree(name))
    .map((skill) => ({ ...skill, aliases: skill.aliases.filter(isFree) }));
  const known = new Set([...shipped, ...skills].map(({ name }) => name));

  return [
    ...shipped.map((skill) => {
      const own = extra.filter(({ skill: name }) => name === skill.name).map(({ alias }) => alias);
      return own.length > 0 ? { ...skill, aliases: [...skill.aliases, ...own] } : skill;
    }),
    ...skills.map((skill) => ({ ...skill, implies: skill.implies.filter((name) => known.has(name)) })),
  ];
}

/** The skill that already has this name, if any. "Dashboards" is found as "dashboard" too. */
export function findByWrittenForm(skills: Skill[], written: string): Skill | undefined {
  const forms = writtenForms(skills);
  const key = skillKey(written);
  const name = [key, `${key}s`, key.replace(/s$/, "")].map((form) => forms.get(form)).find((found) => found !== undefined);
  return skills.find((skill) => skill.name === name);
}

export const labelIn =
  (skills: SkillName[]) =>
  (name: string): string =>
    skills.find((skill) => skill.name === name)?.label ?? name;

function writtenForms(skills: Skill[]): Map<string, string> {
  return new Map(skills.flatMap(({ name, aliases }) => [name, ...aliases].map((form) => [skillKey(form), name] as const)));
}

/** For the shipped list only: a skill that an officer added shows its plain name. */
export const skillLabel = labelIn(SHIPPED_SKILLS);
