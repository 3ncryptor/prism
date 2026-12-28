import type { ProofItem } from "@/lib/schemas/resume";
import { SHIPPED_SKILLS, type Skill } from "@/lib/skills";

export interface SkillShown {
  name: string;
  label: string;
}

export interface SkillSummary {
  /** Used in a project, job or club role, with the entries that show it. */
  shown: (SkillShown & { provenBy: string[] })[];
  /** Only named, for example in a skills list. */
  listed: SkillShown[];
  learning: SkillShown[];
}

const plain = (text: string) => text.toLowerCase().replace(/[\s-]+/g, " ");

/** False for a skill that Prism added because another one implies it, such as JavaScript for React. */
function isWritten({ name, quote }: { name: string; quote: string }, skill: Skill | undefined): boolean {
  const words = ` ${plain(quote).replace(/[^\p{L}\p{N}+#.]+|\.(?=\s|$)/gu, " ")} `;
  const written = [name, ...(skill ? [skill.label, ...skill.aliases] : [])].map(plain);
  return written.some((form) => words.includes(` ${form.replace(/[^\p{L}\p{N}+#.]+/gu, " ")} `));
}

/** The skills a student wrote, each once, by how well the resume shows it. */
export function summariseSkills(items: ProofItem[], known: Skill[] = SHIPPED_SKILLS): SkillSummary {
  const skillsByName = new Map(known.map((skill) => [skill.name, skill]));
  const uses = items.flatMap((item) =>
    item.skills.filter((found) => isWritten(found, skillsByName.get(found.name))).map(({ name, use }) => ({ name, use, title: item.title })),
  );
  const names = [...new Set(uses.map(({ name }) => name))].sort();
  const withUse = (use: string) => new Set(uses.filter((found) => found.use === use).map(({ name }) => name));
  const used = withUse("USED");
  const learning = withUse("LEARNING");
  const show = (name: string): SkillShown => ({ name, label: skillsByName.get(name)?.label ?? name });

  return {
    shown: names
      .filter((name) => used.has(name))
      .map((name) => ({
        ...show(name),
        provenBy: [...new Set(uses.filter((found) => found.name === name && found.use === "USED").map(({ title }) => title))],
      })),
    learning: names.filter((name) => learning.has(name) && !used.has(name)).map(show),
    listed: names.filter((name) => !used.has(name) && !learning.has(name)).map(show),
  };
}
