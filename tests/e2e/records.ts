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
  const user = {
    _id,
    email,
    name: "Asha Verma",
    role: "STUDENT",
    passwordHash: await hash(password, 4),
    sessionVersion: 0,
    emailVerified: now,
    createdAt: now,
    updatedAt: now,
  };
  await withDatabase((db) => db.collection("users").insertOne({ ...user, ...fields }));
  return { id: _id.toHexString(), email, password };
}

export const addOfficer = () => addStudent({ name: "Test Officer", role: "ADMIN" });

/** Students of one class, named so that a search finds only them. */
export async function addClass(name: string, size: number): Promise<void> {
  const students = Array.from({ length: size }, (_, n) => ({
    _id: new ObjectId(),
    name: `${name} ${String(n).padStart(3, "0")}`,
    email: `${randomUUID()}@college.example`,
    role: "STUDENT",
    facts: { cgpa: { value: 6 + (n % 40) / 10, source: "STUDENT" }, branch: { value: n % 2 ? "CSE" : "ECE", source: "STUDENT" } },
  }));
  await withDatabase((db) => db.collection("users").insertMany(students));
}

/** Students with a resume in use and these facts. They can't sign in. */
export async function addApplicants(facts: { cgpa?: number; branch: string; batch: number }[]): Promise<void> {
  const students = facts.map((values, n) => ({
    _id: new ObjectId(),
    name: `Applicant ${n}`,
    email: `${randomUUID()}@college.example`,
    role: "STUDENT",
    facts: Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value, source: "STUDENT" }])),
  }));
  await withDatabase(async (db) => {
    await db.collection("users").insertMany(students);
    const resumes = students.map(({ _id }) => ({
      studentId: _id.toHexString(),
      role: "SDE",
      isPublished: true,
      contentHash: randomUUID(),
      activeVersionId: randomUUID(),
      createdAt: new Date(),
    }));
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
  {
    type: "SKILL_LIST",
    title: "Learning",
    text: "Learning Kubernetes",
    skills: [{ name: "kubernetes", use: "LEARNING", quote: "Learning Kubernetes" }],
  },
];

/** What the AI service saves when it has read a resume. No such service runs in these tests. */
export async function finishReading(resumeId: string): Promise<void> {
  const resumeVersionId = `${resumeId}:v1`;
  await withDatabase(async (db) => {
    const items = ITEMS.map((item, position) => ({
      ...item,
      resumeId,
      resumeVersionId,
      itemKey: `item-${position}`,
      position,
      months: null,
      hasOutcome: false,
      isPublished: true,
    }));
    await db.collection("proofItems").insertMany(items);
    await db
      .collection<{ _id: string }>("resumes")
      .updateOne({ _id: resumeId }, { $set: { status: "READY", activeVersionId: resumeVersionId, isPublished: true } });
    await db.collection("jobQueue").updateMany({ "payload.resumeId": resumeId }, { $set: { state: "DONE", finishedAt: new Date() } });
  });
}

export async function addReadyResume(studentId: string): Promise<string> {
  const id = randomUUID();
  const now = new Date();
  await withDatabase((db) =>
    db.collection<{ _id: string }>("resumes").insertOne({
      _id: id,
      studentId,
      role: "SDE",
      fileId: new ObjectId().toHexString(),
      fileName: "order_app.pdf",
      contentHash: id,
      status: "UPLOADED",
      error: null,
      isPublished: false,
      activeVersionId: null,
      needsCheck: true,
      hasHiddenText: true,
      createdAt: now,
      updatedAt: now,
    } as { _id: string }),
  );
  await finishReading(id);
  return id;
}

/** What the AI service saves when it has reviewed a resume. The lines stand in single.pdf. */
export async function addReview(resumeId: string): Promise<void> {
  const point = {
    kind: "NO_RESULT",
    entry: "item-0",
    problem: "It names no result.",
    fix: "Say how many people used it.",
    example: "Built [what you made] in React, used by [number] students.",
  };
  const points = [
    { ...point, quote: "Built an ordering app used by 400 students" },
    { ...point, kind: "EMPTY_WORDS", quote: "Python, FastAPI, PostgreSQL", example: "" },
  ];
  const strengths = [{ entry: "item-0", quote: "Cut the average waiting time from 14 minutes to 6 minutes", why: "It says who used it." }];
  await withDatabase((db) =>
    db
      .collection<{ _id: string }>("resumeVersions")
      .updateOne(
        { _id: `${resumeId}:v1` },
        { $set: { resumeId, contentHash: resumeId, pipelineVersion: "v1", review: { state: "READY", messageToReader: false, points, strengths } } },
        { upsert: true },
      ),
  );
}

const LONG_TITLE = "Machine learning and data platform engineering intern, Bengaluru or remote";

/** Three results that an officer published: a good one, one that needs a look and one that a rule stopped. */
export async function addPublishedResults(studentId: string): Promise<string[]> {
  const now = new Date();
  const company = { _id: randomUUID(), name: "Acme", nameKey: randomUUID(), notes: "", createdAt: now, updatedAt: now };
  const entry = { _id: randomUUID(), studentId, resumeVersionId: randomUUID(), itemKey: "p1", title: "Canteen Orders", type: "PROJECT" };
  const need = (id: string, text: string) => ({
    id,
    kind: "MUST",
    core: false,
    text,
    skills: [],
    anyOf: false,
    acceptEquivalents: [],
    check: "NEEDS_READING",
    jdQuote: null,
  });
  const mark = (itemId: string, value: number, d: number) => ({
    itemId,
    mark: value,
    chances: { a: 0, b: 0, c: 0, d, e: 0 },
    basis: "AI",
    clear: true,
    proofItemId: value > 0.5 ? entry._id : null,
  });
  const marks = [mark("python", 0.8, 0), mark("docker", 0.35, 1), mark("comms", 0, 0)];
  const results = [
    { title: LONG_TITLE, group: "GOOD", rules: [], marks },
    { title: "Backend intern", group: "NEEDS_LOOK", rules: [], marks },
    { title: "SDE intern", group: "NOT_ELIGIBLE", rules: [{ rule: "MIN_CGPA", result: "FAIL", blocking: true }], marks: [] },
  ].map(({ title, ...result }) => ({ title, result, jobId: randomUUID(), runId: randomUUID() }));

  const other = {
    _id: new ObjectId(),
    email: `${randomUUID()}@example.test`,
    name: "Meera Iyer",
    role: "STUDENT",
    facts: { branch: { value: "CSE", source: "OFFICER" } },
    passwordHash: "none",
    createdAt: now,
    updatedAt: now,
  };

  const records: Record<string, object[]> = {
    companies: [company],
    proofItems: [entry],
    jobs: results.map(({ jobId, title }) => ({
      _id: jobId,
      companyId: company._id,
      title,
      role: "AI",
      fileId: new ObjectId().toHexString(),
      checklistVersion: 1,
      isOpen: false,
      createdAt: now,
      updatedAt: now,
    })),
    checklists: results.map(({ jobId }) => ({
      _id: randomUUID(),
      jobId,
      version: 1,
      revision: 1,
      isEdited: true,
      status: "APPROVED",
      items: [need("python", "Python"), need("docker", "Docker"), need("comms", "Explains technical work to people outside the team")],
      rules: [{ type: "MIN_CGPA", value: 8.5, blocking: true }],
      notCheckable: [],
      unfair: [],
      hasOrder: false,
      roleTags: [],
      jdText: "",
      source: "FORM",
      draftedBy: "AI",
      notes: [],
      form: null,
      schemaVersion: 1,
      approvedAt: now,
      approvedBy: "o",
      createdAt: now,
      updatedAt: now,
    })),
    runs: results.map(({ runId, jobId }) => ({ _id: runId, jobId, checklistVersion: 1, status: "DONE", isPublished: true, createdAt: now })),
    // The student is on the first list, with one other, and not on the third.
    users: [other],
    announcements: results.map(({ runId, jobId }, n) => ({
      _id: runId,
      jobId,
      showNames: true,
      publishedAt: new Date(now.getTime() - n),
      studentIds: [[studentId, other._id.toHexString()], [], [other._id.toHexString()]][n],
    })),
    runResults: results.map(({ runId, jobId, result }) => ({
      _id: randomUUID(),
      runId,
      jobId,
      studentId,
      eligible: "ELIGIBLE",
      score: 64.2,
      position: 7,
      notes: [],
      ...result,
    })),
  };
  await withDatabase(async (db) => {
    for (const [name, documents] of Object.entries(records)) await db.collection(name).insertMany(documents);
  });
  return results.map(({ jobId }) => jobId);
}
