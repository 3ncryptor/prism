import { resumeRepository } from "@/lib/db/repositories/resumeRepository";
import { readFile } from "@/lib/files/store";
import { ApiError } from "@/lib/http/errors";
import { ResumeNotFoundError } from "@/lib/services/resumeService";
import { recordAudit } from "@/lib/services/auditService";

/** The PDF of a resume its student has in use. Officers see no other (buildPlan.md section 24.1). */
export async function openResume(id: string, officerId: string): Promise<{ name: string; data: Buffer }> {
  const resume = await resumeRepository.findInUse(id);
  const stored = resume && (await readFile(resume.fileId, { ownerId: resume.studentId }));
  if (!stored) throw new ApiError("NOT_FOUND", "This resume is not in use any more, so it can't be opened.");
  await recordAudit({ action: "RESUME_OPENED", actorId: officerId, targetId: id });
  return { name: stored.file.name, data: stored.data };
}

/** The student's own PDF. */
export async function openOwnResume(id: string, studentId: string): Promise<{ name: string; data: Buffer }> {
  const resume = await resumeRepository.findOwn(id, studentId);
  const stored = resume && (await readFile(resume.fileId, { ownerId: studentId }));
  if (!stored) throw new ResumeNotFoundError();
  return { name: stored.file.name, data: stored.data };
}
