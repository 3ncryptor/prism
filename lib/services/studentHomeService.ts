import { resumeRepository } from "@/lib/db/repositories/resumeRepository";
import { isBeingRead } from "@/lib/schemas/resume";
import { listNews, type NewsItem } from "@/lib/services/newsService";
import { getProfile } from "@/lib/services/profileService";
import { listResumes, type ListedResume } from "@/lib/services/resumeService";
import { countAskedSkills } from "@/lib/services/skillDemand";
import { getSkills } from "@/lib/services/skillService";
import { summariseSkills } from "@/lib/services/skillSummary";
import { listOwnResults, type StudentJobResult } from "@/lib/services/studentResultService";
import { labelIn } from "@/lib/skills";

const MOST_ASKED = 6;

export type SkillLevel = "SHOWN" | "LEARNING" | "LISTED" | "MISSING";

export interface StudentHome {
  resumes: ListedResume[];
  isReading: boolean;
  /** Jobs where the company has the student's name, and is not done with them. */
  inProcess: (StudentJobResult & { progress: NonNullable<StudentJobResult["progress"]> })[];
  news: NewsItem[];
  /** Facts that companies filter on and the student has not given. */
  missingFacts: string[];
  /** The skills that most open jobs ask for, and how the resumes in use show them. */
  asked: { label: string; jobs: number; level: SkillLevel }[];
}

export async function getStudentHome(studentId: string): Promise<StudentHome> {
  const [resumes, results, news, profile, asked] = await Promise.all([
    listResumes(studentId),
    listOwnResults(studentId),
    listNews(studentId),
    getProfile(studentId),
    findAskedSkills(studentId),
  ]);
  return {
    resumes,
    isReading: resumes.some(isBeingRead),
    inProcess: results.flatMap((result) => (result.progress && !result.progress.isOver ? [{ ...result, progress: result.progress }] : [])),
    news: news.filter(({ isNew }) => isNew),
    missingFacts: [!profile.cgpa && "CGPA", !profile.branch && "branch", !profile.batch && "year of graduation"].filter((fact) => fact !== false),
    asked,
  };
}

async function findAskedSkills(studentId: string): Promise<StudentHome["asked"]> {
  const [counts, resumes, skills] = await Promise.all([countAskedSkills(), resumeRepository.listOwn(studentId), getSkills()]);
  const versionIds = resumes.flatMap(({ isPublished, activeVersionId }) => (isPublished && activeVersionId ? activeVersionId : []));
  if (versionIds.length === 0) return [];
  const { shown, learning, listed } = summariseSkills(await resumeRepository.findItems(versionIds), skills);
  const labelOf = labelIn(skills);
  const has = (group: { name: string }[], skill: string) => group.some(({ name }) => name === skill);
  const levelOf = (skill: string): SkillLevel =>
    has(shown, skill) ? "SHOWN" : has(learning, skill) ? "LEARNING" : has(listed, skill) ? "LISTED" : "MISSING";
  return [...counts]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .slice(0, MOST_ASKED)
    .map(([name, jobs]) => ({ label: labelOf(name), jobs, level: levelOf(name) }));
}
