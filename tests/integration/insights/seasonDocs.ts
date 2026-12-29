import { Binary, ObjectId, type Db } from "mongodb";
import { entriesOf, itemsOf, MADE, madeDay, marksOf, resultsOf, skillName, type MadeSeason } from "../../helpers/madeSeason";

/** The same ID for the same made-up student, whichever test asks. */
export const userId = (madeId: string): string => Buffer.from(madeId.padEnd(12, "_")).toString("hex");

const VECTOR = new Binary(new Uint8Array(384 * 4)); // as large as a real one, so that timings mean something
const fact = (value: unknown) => (value === null ? undefined : { value, source: "OFFICER" });

/** Saves a made-up season as Prism would hold it: accounts, resumes with entries, jobs, runs with all marks, and shortlists. */
export async function addSeason(db: Db, made: MadeSeason = MADE[2028]): Promise<void> {
  const now = new Date();
  const dates = { createdAt: now, updatedAt: now };
  const insert = (name: string, records: object[]) => db.collection(name).insertMany(records as never[]);
  const studentOf = new Map(made.students.map((student) => [student.id, student]));
  const jobOf = new Map(made.jobs.map((job) => [job.id, { ...job, items: itemsOf(job) }]));
  const ready = made.students.filter(({ resumeReadyOn }) => resumeReadyOn);

  await insert("users", made.students.map(({ id, name, email, branch, batch, cgpa }) => ({
    _id: new ObjectId(userId(id)), name, email: `${id}.${email}`, role: "STUDENT", passwordHash: "secret-hash", sessionVersion: 0,
    facts: { branch: fact(branch), batch: fact(batch), cgpa: fact(cgpa) }, availableForPlacement: true, ...dates,
  })));
  await insert("resumes", ready.map(({ id }) => ({
    _id: `resume-${id}`, studentId: userId(id), role: "SDE", fileId: "f", fileName: "private_name.pdf", contentHash: id, status: "READY", error: null,
    isPublished: true, activeVersionId: `v-${id}`, needsCheck: false, hasHiddenText: false, ...dates,
  })));
  await insert("proofItems", ready.flatMap(({ id, skills }) =>
    Object.entries(skills).map(([skill, use]) => ({
      _id: `${id}-${skill}`, studentId: userId(id), resumeId: `resume-${id}`, resumeVersionId: `v-${id}`, itemKey: skill, type: "PROJECT", title: skill,
      text: `Work with ${skill}`, skills: [{ name: skillName(skill), use, quote: skill }], months: null, hasOutcome: false, isPublished: true, vector: VECTOR,
    })),
  ));

  for (const { id, name } of made.companies) {
    await db.collection("companies").updateOne({ _id: id as never }, { $set: { name, nameKey: id, notes: "", ...dates } }, { upsert: true });
  }
  await insert("jobs", made.jobs.map(({ id, companyId, title, role, uploadedOn }) => ({
    _id: id, companyId, title, role, fileId: "f", checklistVersion: 1, isOpen: false, createdAt: madeDay(uploadedOn), updatedAt: now,
  })));
  await insert("checklists", [...jobOf.values()].map(({ id, items, minCgpa }) => ({
    _id: `${id}-1`, jobId: id, version: 1, revision: 0, isEdited: false, status: "APPROVED", items,
    rules: [{ type: "MIN_CGPA", value: minCgpa, blocking: true }, { type: "BATCH", anyOf: [made.season], blocking: true }],
    notCheckable: [], unfair: [], hasOrder: false, roleTags: [], jdText: "", source: "FORM", draftedBy: "AI", notes: [], form: null, schemaVersion: 1,
    approvedAt: now, approvedBy: "o", ...dates,
  })));
  const run = { checklistVersion: 1, isPublished: false, createdBy: "o", usesAi: true, students: made.students.length };
  await insert("runs", made.jobs.flatMap(({ id, uploadedOn }) => [
    { _id: `run-${id}`, jobId: id, status: "DONE", createdAt: madeDay(uploadedOn), ...run },
    // Newer ones without results must not hide it.
    { _id: `failed-${id}`, jobId: id, status: "FAILED", createdAt: now, ...run },
  ]));
  await insert("runResults", resultsOf(made).map(({ jobId, studentId, group, score, position }) => {
    const marks = group === "NOT_ELIGIBLE" ? [] : marksOf(jobOf.get(jobId)!.items, studentOf.get(studentId)!);
    return {
      _id: `${jobId}-${studentId}`, runId: `run-${jobId}`, jobId, studentId: userId(studentId), group, score, position, otherwise: null, marks, rules: [], notes: [],
      resumes: marks.length > 0 ? [{ resume: { resumeId: `resume-${studentId}`, role: "SDE" }, fit: 0.5, state: "READ", marks, notes: [] }] : [],
      resumeId: marks.length > 0 ? `resume-${studentId}` : null, versionId: null, fit: 0.5, confidence: 80, eligible: group === "NOT_ELIGIBLE" ? group : "ELIGIBLE",
    };
  }));
  await insert("shortlists", entriesOf(made).map(({ id, studentId, ...entry }) => ({
    _id: id, studentId: userId(studentId), ...entry, note: "", overrideReason: null, addedBy: "o", updatedAt: now,
  })));
}
