import { randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { MongoClient, ObjectId, type Db } from "mongodb";

/** Works on the test run's own database, for states that the pages alone can't reach. */
export async function withDatabase<T>(work: (db: Db) => Promise<T>): Promise<T> {
  const client = new MongoClient(process.env.MONGODB_URI!);
  try {
    return await work(client.db());
  } finally {
    await client.close();
  }
}

export async function addStudent(fields: object = {}) {
  const email = `${randomUUID()}@college.example`;
  const password = "student-password";
  const _id = new ObjectId();
  const now = new Date();
  const user = { _id, email, name: "Asha Verma", role: "STUDENT", passwordHash: await hash(password, 4), sessionVersion: 0, emailVerified: now, createdAt: now, updatedAt: now };
  await withDatabase((db) => db.collection("users").insertOne({ ...user, ...fields }));
  return { id: _id.toHexString(), email, password };
}

export const addOfficer = () => addStudent({ name: "Test Officer", role: "ADMIN" });

/** Students with a resume in use and these facts. They can't sign in. */
export async function addApplicants(facts: { cgpa?: number; branch: string; batch: number }[]): Promise<void> {
  const students = facts.map((values) => ({
    _id: new ObjectId(),
    email: `${randomUUID()}@college.example`,
    role: "STUDENT",
    facts: Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value, source: "STUDENT" }])),
  }));
  await withDatabase(async (db) => {
    await db.collection("users").insertMany(students);
    const resumes = students.map(({ _id }) => ({ studentId: _id.toHexString(), role: "SDE", isPublished: true, contentHash: randomUUID() }));
    await db.collection("resumes").insertMany(resumes);
  });
}

const ITEMS = [
  {
    type: "PROJECT",
    title: "Canteen Orders",
    text: "Canteen Orders\nBuilt the order page in React and the API in Node.js. 400 students used it.",
    skills: [
      { name: "react", use: "USED", quote: "Built the order page in React" },
      { name: "node.js", use: "USED", quote: "the API in Node.js" },
    ],
  },
  { type: "SKILL_LIST", title: "Skills", text: "Docker, Git", skills: [{ name: "docker", use: "LISTED", quote: "Docker, Git" }] },
  { type: "SKILL_LIST", title: "Learning", text: "Learning Kubernetes", skills: [{ name: "kubernetes", use: "LEARNING", quote: "Learning Kubernetes" }] },
];

/** What the AI service saves when it has read a resume. No such service runs in these tests. */
export async function finishReading(resumeId: string): Promise<void> {
  const resumeVersionId = `${resumeId}:v1`;
  await withDatabase(async (db) => {
    const items = ITEMS.map((item, position) => ({ ...item, resumeId, resumeVersionId, itemKey: `item-${position}`, position, months: null, hasOutcome: false, isPublished: true }));
    await db.collection("proofItems").insertMany(items);
    await db.collection<{ _id: string }>("resumes").updateOne({ _id: resumeId }, { $set: { status: "READY", activeVersionId: resumeVersionId, isPublished: true } });
  });
}

export async function addReadyResume(studentId: string): Promise<string> {
  const id = randomUUID();
  const now = new Date();
  await withDatabase((db) =>
    db.collection<{ _id: string }>("resumes").insertOne({
      _id: id, studentId, role: "SDE", fileId: new ObjectId().toHexString(), fileName: "order_app.pdf", contentHash: id, status: "UPLOADED",
      error: null, isPublished: false, activeVersionId: null, needsCheck: true, hasHiddenText: true, createdAt: now, updatedAt: now,
    } as { _id: string }),
  );
  await finishReading(id);
  return id;
}
