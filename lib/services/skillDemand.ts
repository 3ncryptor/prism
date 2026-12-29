import { checklistRepository } from "@/lib/db/repositories/checklistRepository";
import { jobRepository } from "@/lib/db/repositories/jobRepository";

/** How many open jobs ask for each skill, by the skill's name. Only approved criteria count. */
export async function countAskedSkills(): Promise<Map<string, number>> {
  const jobs = (await jobRepository.list()).filter(({ isOpen }) => isOpen);
  const checklists = (await checklistRepository.findCurrent(jobs)).filter(({ status }) => status === "APPROVED");
  const names = checklists.flatMap(({ items }) => [...new Set(items.flatMap(({ skills }) => skills))]);
  return new Map([...Map.groupBy(names, (name) => name)].map(([name, all]) => [name, all.length]));
}
