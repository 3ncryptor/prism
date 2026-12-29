import { RESUME_ROLES } from "@/lib/config/resumeRoles";
import { OTHER_BRANCH, type StudentFilter } from "@/lib/schemas/studentList";

/** The filters in use in words, or an empty text when there are none. */
export function describeFilter({ q, view, role, skill, branch, minCgpa, maxCgpa }: StudentFilter): string {
  return [
    view === "PLACED" && "placed",
    view === "IN_PROCESS" && "in process with a company",
    view === "NOT_PLACED" && "not placed",
    view === "NO_RESUME" && "no resume",
    view === "NOT_SHORTLISTED" && "never shortlisted",
    q && `the name "${q}"`,
    role && `role ${RESUME_ROLES[role]}`,
    skill && `skill ${skill}`,
    branch && (branch === OTHER_BRANCH ? "other branches" : `branch ${branch}`),
    minCgpa !== undefined && `CGPA from ${minCgpa}`,
    maxCgpa !== undefined && `CGPA up to ${maxCgpa}`,
  ]
    .filter(Boolean)
    .join(", ");
}
