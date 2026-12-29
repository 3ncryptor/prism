import { ObjectId, type Db } from "mongodb";
import type { Group } from "@/lib/schemas/run";

const SETTINGS = { read: { unclearBelow: 0.6 }, groups: { strongCoreUsed: 0.5 }, confidence: { high: 75, medium: 40 } };

export interface MadeUpStudent {
  name: string;
  group: Group;
  /** Over the usual fields of the result. */
  result?: object;
  user?: object;
}

const PROOF = {
  react: { type: "PROJECT", title: "Canteen Orders", text: "Canteen Orders\nBuilt the order page in React for 400 students", skills: [{ name: "react", use: "USED", quote: "Built the order page in React for 400 students" }] },
  docker: { type: "SKILL_LIST", title: "Skills", text: "Python, Docker, Git", skills: [{ name: "docker", use: "LISTED", quote: "Python, Docker, Git" }] },
};

const mark = (itemId: keyof typeof PROOF, answer: "a" | "b" | "c" | "d" | "e", studentId: string) => ({
  itemId,
  mark: { a: 1, b: 0.8, c: 0.5, d: 0.35, e: 0 }[answer],
  chances: { a: 0, b: 0, c: 0, d: 0, e: 0, [answer]: 1 },
  basis: "AI",
  clear: answer !== "c" && answer !== "d",
  proofItemId: `${itemId}-${studentId}`,
});

/** A result with both skills only in the skills list: 35 of 100 with the usual numbers, and Good with a wide net. */
export function onlyListed(key: string): object {
  const marks = [mark("react", "d", key), mark("docker", "d", key)];
  const resume = { resumeId: `resume-${key}`, versionId: `version-${key}`, role: "AI", hasHiddenText: false, canSendToAi: true };
  return { marks, score: 35, resumes: [{ resume, fit: 1, state: "READ", marks, notes: [] }] };
}

/** As a finished run saves them. */
const countGroups = (students: MadeUpStudent[]) =>
  Object.fromEntries([...Map.groupBy(students, ({ group }) => group)].map(([group, members]) => [group, members.length]));

/**
 * A job, its approved checklist and a run with these results, as the AI service would save them.
 * Runs without AI give few groups, so tests of the groups use this.
 */
export async function addMadeUpRun(db: Db, students: MadeUpStudent[], fields: object = {}) {
  const jobId = new ObjectId().toHexString();
  const companyId = new ObjectId().toHexString();
  const runId = new ObjectId().toHexString();
  const now = new Date();
  const dates = { createdAt: now, updatedAt: now };
  const item = { core: true, kind: "MUST", anyOf: false, acceptEquivalents: [], check: "NAMED_SKILL", jdQuote: null };
  const insert = (name: string, record: object) => db.collection(name).insertOne(record as never);

  await insert("companies", { _id: companyId, name: "Acme", nameKey: companyId, notes: "", ...dates });
  await insert("jobs", { _id: jobId, companyId, title: "AI Engineer Intern", role: "AI", fileId: "f", checklistVersion: 1, isOpen: true, ...dates });
  await insert("checklists", {
    _id: `${jobId}-1`, jobId, version: 1, revision: 0, isEdited: false, status: "APPROVED",
    items: [
      { ...item, id: "react", text: "React", skills: ["react"] },
      { ...item, id: "docker", core: false, text: "Docker", skills: ["docker"] },
    ],
    rules: [{ type: "MIN_CGPA", value: 8, blocking: true }],
    notCheckable: [], unfair: [], hasOrder: false, roleTags: [], jdText: "", source: "FORM", draftedBy: "SKILL_LIST", notes: [], form: null,
    schemaVersion: 1, approvedAt: now, approvedBy: "o", ...dates,
  });
  await insert("runs", {
    _id: runId, jobId, checklistVersion: 1, status: "DONE", isPublished: false, createdBy: "o", createdAt: now, usesAi: true,
    students: students.length, settings: SETTINGS, finishedAt: now, groups: countGroups(students), ...fields,
  });

  const ids: string[] = [];
  for (const [index, { name, group, result, user }] of students.entries()) {
    const _id = new ObjectId();
    const studentId = _id.toHexString();
    ids.push(studentId);
    await insert("users", { _id, name, role: "STUDENT", email: `${studentId}@college.example`, passwordHash: "x", ...dates, ...user });
    const isOut = group === "NOT_ELIGIBLE";
    const resume = { resumeId: `resume-${studentId}`, versionId: `version-${studentId}`, role: "AI", hasHiddenText: false, canSendToAi: true };
    const marks = isOut ? [] : [mark("react", group === "STRONG" ? "a" : "b", studentId), mark("docker", "d", studentId)];
    if (!isOut) {
      for (const [position, [name, proof]] of Object.entries(PROOF).entries()) await insert("proofItems", { _id: `${name}-${studentId}`, studentId, position, resumeId: resume.resumeId, resumeVersionId: resume.versionId, itemKey: name, months: null, hasOutcome: false, ...proof });
      // Its file does not exist, so no quote has a page.
      await insert("resumes", {
        _id: resume.resumeId, studentId, role: "AI", fileId: new ObjectId().toHexString(), fileName: "resume.pdf", contentHash: studentId, status: "READY",
        error: null, isPublished: true, activeVersionId: resume.versionId, needsCheck: false, hasHiddenText: false, ...dates,
      });
    }
    await insert("runResults", {
      runId, jobId, studentId, group, otherwise: null, position: isOut ? null : index + 1,
      eligible: isOut ? "NOT_ELIGIBLE" : "ELIGIBLE",
      rules: [{ rule: "MIN_CGPA", result: isOut ? "FAIL" : "PASS", blocking: true }],
      resumes: isOut ? [] : [{ resume, fit: 1, state: "READ", marks, notes: [] }],
      resumeId: isOut ? null : resume.resumeId, versionId: isOut ? null : resume.versionId, fit: isOut ? null : 0.5,
      score: isOut ? null : 90 - index, confidence: isOut ? null : 67, marks, notes: [], ...result,
    });
  }
  return { jobId, runId, ids };
}
