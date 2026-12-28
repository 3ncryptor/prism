import type { ClientSession } from "mongodb";
import { inTransaction } from "@/lib/db/client";
import { checklistRepository } from "@/lib/db/repositories/checklistRepository";
import { jobRepository } from "@/lib/db/repositories/jobRepository";
import { skillRepository } from "@/lib/db/repositories/skillRepository";
import { ApiError } from "@/lib/http/errors";
import { enqueueJob } from "@/lib/jobs/enqueue";
import type { AddedSkills, NewSkill } from "@/lib/schemas/skill";
import { recordAudit } from "@/lib/services/auditService";
import { findByWrittenForm, labelIn, mergeSkills, SHIPPED_SKILLS, skillKey, type Skill } from "@/lib/skills";

const MAX_ADDED = 500;

export interface SkillRow {
  name: string;
  label: string;
  aliases: string[];
  /** The part of `aliases` that officers added, which they can change. */
  addedAliases: string[];
  /** Labels, not names. */
  implies: string[];
  /** Added by an officer, so it can be removed. */
  isAdded: boolean;
  /** Jobs whose checklist asks for it now. */
  jobs: number;
}

export class SkillNotFoundError extends ApiError {
  constructor() {
    super("NOT_FOUND", "This skill is not on the list.");
    this.name = "SkillNotFoundError";
  }
}

/** Every skill Prism knows now: the shipped ones and the ones officers added. */
export async function getSkills(): Promise<Skill[]> {
  return mergeSkills(await skillRepository.find());
}

/** The officers' own skills first, then the ones that jobs ask for most. */
export async function listSkillRows(): Promise<SkillRow[]> {
  const [added, jobs] = await Promise.all([skillRepository.find(), jobRepository.list()]);
  const checklists = await checklistRepository.findCurrent(jobs);
  const asked = checklists.map(({ items }) => new Set(items.flatMap((item) => [...item.skills, ...item.acceptEquivalents])));
  const skills = mergeSkills(added);
  const label = labelIn(skills);

  return skills
    .map(({ name, label: shown, aliases, implies }) => ({
      name,
      label: shown,
      aliases,
      addedAliases: addedAliasesOf(added, name),
      implies: implies.map(label),
      isAdded: added.skills.some((skill) => skill.name === name),
      jobs: asked.filter((names) => names.has(name)).length,
    }))
    .sort((a, b) => Number(b.isAdded) - Number(a.isAdded) || b.jobs - a.jobs || a.label.localeCompare(b.label));
}

export async function addSkill(input: NewSkill, officerId: string): Promise<{ name: string }> {
  const name = skillKey(input.label);
  await change(officerId, name, (added) => {
    const skills = mergeSkills(added);
    const same = findByWrittenForm(skills, name);
    if (same) throw new ApiError("CONFLICT", "Check the values you entered.", { label: `${same.label} is already on the list.` });
    const unknown = input.implies.find((implied) => !skills.some((skill) => skill.name === implied));
    if (unknown) throw new ApiError("INVALID", "Check the values you entered.", { implies: `"${unknown}" is not on the skill list.` });

    const aliases = checkAliases(input.aliases, { name, label: input.label, aliases: [], implies: [] }, skills);
    return { ...added, skills: [...added.skills, { name, label: input.label, aliases, implies: input.implies }] };
  });
  return { name };
}

/** Replaces what officers added before. The shipped ways to write a skill always stay. */
export async function saveAliases(name: string, wanted: string[], officerId: string): Promise<void> {
  await change(officerId, name, (added) => {
    const own = added.skills.find((skill) => skill.name === name);
    const without = own
      ? { ...added, skills: added.skills.map((skill) => (skill === own ? { ...own, aliases: [] } : skill)) }
      : { ...added, aliases: added.aliases.filter(({ skill }) => skill !== name) };
    const skills = mergeSkills(without);
    const skill = skills.find((known) => known.name === name);
    if (!skill) throw new SkillNotFoundError();

    const aliases = checkAliases(wanted, skill, skills);
    return own
      ? { ...without, skills: without.skills.map((known) => (known.name === name ? { ...known, aliases } : known)) }
      : { ...without, aliases: [...without.aliases, ...aliases.map((alias) => ({ skill: name, alias }))] };
  });
}

/** Only a skill that an officer added, and that no job asks for. */
export async function removeSkill(name: string, officerId: string): Promise<void> {
  await change(officerId, name, async (added, session) => {
    if (!added.skills.some((skill) => skill.name === name)) {
      if (SHIPPED_SKILLS.some((skill) => skill.name === name)) {
        throw new ApiError("CONFLICT", "This skill comes with Prism and can't be removed.");
      }
      throw new SkillNotFoundError();
    }
    if (await checklistRepository.usesSkill(name, session)) {
      throw new ApiError("CONFLICT", "A checklist asks for this skill, so it can't be removed.");
    }
    return {
      ...added,
      skills: added.skills
        .filter((skill) => skill.name !== name)
        .map((skill) => ({ ...skill, implies: skill.implies.filter((implied) => implied !== name) })),
    };
  });
}

type Edit = (added: AddedSkills, session: ClientSession) => AddedSkills | Promise<AddedSkills>;

/** Saves the list together with the job that finds the skills again in resumes already read. */
async function change(officerId: string, name: string, edit: Edit): Promise<void> {
  await inTransaction(async (session) => {
    const seen = await skillRepository.find(session);
    const next = await edit(seen, session);
    if (next.skills.length + next.aliases.length > MAX_ADDED) {
      throw new ApiError("CONFLICT", `Officers can add at most ${MAX_ADDED} skills and other ways to write them.`);
    }
    if (!(await skillRepository.replace(seen, { skills: next.skills, aliases: next.aliases }, session))) {
      throw new ApiError("CONFLICT", "Another officer changed the list at the same moment. Try again.");
    }
    const version = seen.version + 1;
    await enqueueJob({ key: `skills.refresh:${version}`, type: "skills.refresh", payload: { version } }, session);
  });
  await recordAudit({ action: "SKILLS_CHANGED", actorId: officerId, targetId: name });
}

const addedAliasesOf = (added: AddedSkills, name: string): string[] =>
  added.skills.find((skill) => skill.name === name)?.aliases ??
  added.aliases.filter(({ skill }) => skill === name).map(({ alias }) => alias);

/** Drops repeats and forms the skill already has. A form of another skill is refused. */
function checkAliases(wanted: string[], skill: Skill, skills: Skill[]): string[] {
  const own = new Set([skill.name, ...skill.aliases].map(skillKey));
  const fresh = wanted.filter(
    (alias, index) => !own.has(skillKey(alias)) && wanted.findIndex((other) => skillKey(other) === skillKey(alias)) === index,
  );
  for (const alias of fresh) {
    const other = findByWrittenForm(skills, alias);
    if (other && other.name !== skill.name) {
      throw new ApiError("CONFLICT", "Check the values you entered.", { aliases: `"${alias}" already means ${other.label}.` });
    }
  }
  return fresh;
}
