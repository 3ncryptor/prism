/**
 * Fills a database with made-up students, resumes, companies, finished runs and outcomes, without AI:
 * `npm run seed:demo`. Make the files first: `cd ai && uv run python -m evals make-data`.
 *
 * It deletes everything in the database, so it refuses one that holds other accounts.
 * Spec: buildPlan.md section 26.
 */
import "@/lib/config/loadEnv";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { hashPassword } from "@/lib/auth/password";
import { closeMongoConnection, getDb, inTransaction } from "@/lib/db/client";
import { ensureIndexes } from "@/lib/db/indexes";
import { checklistRepository } from "@/lib/db/repositories/checklistRepository";
import { companyRepository } from "@/lib/db/repositories/companyRepository";
import { jobQueueRepository } from "@/lib/db/repositories/jobQueueRepository";
import { jobRepository } from "@/lib/db/repositories/jobRepository";
import { resumeRepository } from "@/lib/db/repositories/resumeRepository";
import { runRepository } from "@/lib/db/repositories/runRepository";
import { userRepository } from "@/lib/db/repositories/userRepository";
import { saveFile } from "@/lib/files/store";
import type { Checklist } from "@/lib/schemas/checklist";
import type { ResumeRole } from "@/lib/config/resumeRoles";
import { saveProfile } from "@/lib/services/profileService";
import { addDemoOutcomes } from "./demo-outcomes";

const MADE = path.join("ai", "evals", ".cache", "made", "e2");
const ANSWERS = path.join("ai", "evals", "data", "made", "e2");
const DEMO_DOMAIN = "demo.prism.example";
const STUDENTS = 60;
const JOB_ROLES: Record<string, ResumeRole> = { "fullstack-ai": "AI", ml: "AI", frontend: "SDE", "data-analyst": "DATA", product: "PRODUCT" };
const PUBLISHED = ["fullstack-ai", "frontend", "data-analyst"];
/** Its shortlist is still empty, to show what comes before sending. */
const NOT_SENT = "product";
const CHECK_EVERY_MS = 2_000;

interface MadeResume {
  id: string;
  studentId: string;
  name: string;
  role: ResumeRole;
}
interface MadeStudent {
  id: string;
  branch: string | null;
  batch: number | null;
  cgpa: number | null;
}
interface MadeJob {
  id: string;
  form: Record<string, string>;
  checklist: Pick<Checklist, "items" | "rules" | "roleTags" | "jdText">;
}

const readJson = async <T>(file: string): Promise<T> => JSON.parse(await readFile(file, "utf8")) as T;
const emailOf = (name: string, id: string) => `${name.toLowerCase().replace(/[^a-z]+/g, ".")}.${id}@${DEMO_DOMAIN}`;

async function emptyDatabase() {
  const db = await getDb();
  const others = await db.collection("users").countDocuments({ email: { $not: { $regex: `@${DEMO_DOMAIN.replaceAll(".", "\\.")}$` } } });
  if (others > 0) throw new Error(`This database holds ${others} accounts that are not demo accounts. Nothing was changed.`);
  await db.dropDatabase();
  await ensureIndexes(db);
}

async function addStudent(student: MadeStudent, resumes: MadeResume[], passwordHash: string): Promise<string> {
  const { name } = resumes[0];
  const email = emailOf(name, student.id);
  const user = await userRepository.create({ email, name, passwordHash, role: "STUDENT" });
  const { cgpa, branch, batch } = student;
  await saveProfile(user._id, { cgpa, branch, batch, phone: null, availableForPlacement: true });

  for (const { id: madeId, role } of resumes) {
    const file = await saveFile({ data: await readFile(path.join(MADE, "resumes", `${madeId}.pdf`)), ownerId: user._id, kind: "RESUME" });
    const id = randomUUID();
    const fields = { id, studentId: user._id, role, fileId: file.id, fileName: `${role.toLowerCase()}-resume.pdf`, contentHash: file.sha256 };
    await inTransaction(async (session) => {
      await resumeRepository.create(fields, session);
      await jobQueueRepository.create({ key: `resume.read:${id}`, type: "resume.read", payload: { resumeId: id }, studentId: user._id }, session);
    });
  }
  return email;
}

/** A job whose checklist an officer has approved. */
async function addJob({ id: madeId, form, checklist }: MadeJob, officerId: string): Promise<string> {
  const company = await companyRepository.create(form["Company Name"]);
  const file = await saveFile({ data: await readFile(path.join(MADE, "jobs", `${madeId}.pdf`)), ownerId: officerId, kind: "JD" });
  const id = randomUUID();
  await inTransaction(async (session) => {
    await jobRepository.create({ id, companyId: company._id, title: form.Designation, role: JOB_ROLES[madeId], fileId: file.id }, session);
    await checklistRepository.createFirst(id, session);
  });
  const items = checklist.items.map((item) => ({ ...item, acceptEquivalents: item.acceptEquivalents ?? [] }));
  const { rules, roleTags, jdText } = checklist;
  const approved = { items, rules, roleTags, jdText, revision: 1, isEdited: true, hasOrder: false, status: "APPROVED", approvedAt: new Date(), approvedBy: officerId };
  await (await getDb()).collection("checklists").updateOne({ jobId: id, version: 1 }, { $set: approved });
  return id;
}

async function addRun(jobId: string, officerId: string): Promise<string> {
  const id = randomUUID();
  await inTransaction(async (session) => {
    await runRepository.create({ _id: id, jobId, checklistVersion: 1, createdBy: officerId }, session);
    await jobQueueRepository.create({ key: `run.match:${id}`, type: "run.match", payload: { runId: id } }, session);
  });
  return id;
}

async function finishJobs(what: string) {
  const queue = (await getDb()).collection("jobQueue");
  for (;;) {
    const left = await queue.countDocuments({ state: { $nin: ["DONE", "FAILED"] } });
    console.log(`${what}: ${left} left`);
    if (left === 0) break;
    await new Promise((resolve) => setTimeout(resolve, CHECK_EVERY_MS));
  }
  const failed = await queue.countDocuments({ state: "FAILED" });
  if (failed > 0) throw new Error(`${failed} jobs failed. See the jobQueue collection.`);
}

async function main() {
  const made = await readJson<MadeResume[]>(path.join(MADE, "resumes.json"));
  const { students } = await readJson<{ students: MadeStudent[] }>(path.join(ANSWERS, "answers.json"));
  const jobs = (await readJson<MadeJob[]>(path.join(ANSWERS, "jobs.json"))).filter(({ id }) => id in JOB_ROLES);

  await emptyDatabase();
  const password = process.env.DEMO_PASSWORD || randomBytes(9).toString("base64url");
  const passwordHash = await hashPassword(password);
  const officer = await userRepository.create({ email: `officer@${DEMO_DOMAIN}`, name: "Demo Officer", passwordHash, role: "ADMIN" });
  const emails: string[] = [];
  for (const student of students.slice(0, STUDENTS)) {
    emails.push(await addStudent(student, made.filter(({ studentId }) => studentId === student.id), passwordHash));
  }

  const worker = spawn("uv", ["run", "python", "-m", "prism.cli", "worker"], { cwd: "ai", stdio: "inherit", env: { ...process.env, AI_MODE: "off" } });
  try {
    await finishJobs("Resumes to read");
    const runs = new Map<string, string>();
    const sentJobs: string[] = [];
    for (const job of jobs) {
      const jobId = await addJob(job, officer._id);
      runs.set(job.id, await addRun(jobId, officer._id));
      if (job.id !== NOT_SENT) sentJobs.push(jobId);
    }
    await finishJobs("Jobs to match");
    for (const madeId of PUBLISHED) {
      const run = await runRepository.findById(runs.get(madeId) ?? "");
      if (run) await inTransaction((session) => runRepository.setPublished(run, true, session));
    }
    await addDemoOutcomes(sentJobs, officer._id);
  } finally {
    worker.kill("SIGINT");
  }
  console.table([
    { role: "Officer", email: officer.email, password },
    { role: "Student", email: emails[0], password },
  ]);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeMongoConnection);
