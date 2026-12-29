import { randomBytes } from "node:crypto";
import { hash } from "bcryptjs";
import { ObjectId, type Db } from "mongodb";
import { assistantThreadRepository } from "@/lib/db/repositories/assistantThreadRepository";
import { deleteAccount } from "@/lib/services/accountService";
import type { AssistantEvent } from "@/lib/services/assistantService";
import { startAiService } from "../aiService";
import { codeOf, dataOf } from "../resumes/api";
import { signedIn } from "../resumes/session";
import { startTestDatabase } from "../testDatabase";
import { officerApi as api } from "./api";
import { addMadeUpRun } from "./results";

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("../../../lib/auth/session", () => ({
  getSession: async () => jest.requireActual("../resumes/session").signedIn,
}));
jest.setTimeout(60_000);

/** The real AI service with a pretended model: ai/tests/pretend_assistant.py. */
describe("the assistant", () => {
  const officer = new ObjectId().toString();
  let db: Db;
  let stop: () => Promise<void>;
  let service: Awaited<ReturnType<typeof startAiService>>;

  beforeAll(async () => {
    ({ db, stop } = await startTestDatabase());
    process.env.AI_SERVICE_SECRET = randomBytes(32).toString("hex");
    service = await startAiService({ MONGODB_URI: process.env.MONGODB_URI!, AI_SERVICE_SECRET: process.env.AI_SERVICE_SECRET, PRETEND_ASSISTANT: "1" });
  }, 90_000);
  afterAll(async () => {
    await service?.stop();
    await stop();
  });
  beforeEach(async () => {
    for (const { name } of await db.listCollections().toArray()) await db.collection(name).deleteMany({});
    signedIn.user = { id: officer, role: "ADMIN" };
    process.env.AI_SERVICE_URL = service.url;
  });

  const addClass = () => addMadeUpRun(db, [{ name: "Asha Verma", group: "STRONG" }, { name: "Bela Rao", group: "GOOD" }], { groups: { STRONG: 1, GOOD: 1 } });
  const question = { message: "What did Asha build?" };
  const left = async (jobId: string) => dataOf(await api.thread(jobId)).questionsLeft;
  const answerIn = (events: AssistantEvent[]) => {
    const last = events[events.length - 1];
    if (last.type !== "answer") throw new Error(`No answer: ${JSON.stringify(last)}`);
    return last;
  };

  it("shows the steps, then the answer with names and proof, and keeps the conversation", async () => {
    const { jobId, ids } = await addClass();
    expect(dataOf(await api.thread(jobId))).toMatchObject({ thread: null, questionsLeft: 20, starters: ["Who used React in real work?", expect.any(String), "What if React becomes good to have?"] });

    const events = dataOf(await api.ask(jobId, question));

    expect(events[0]).toEqual({ type: "step", tool: "getResult" });
    const { threadId, turn, questionsLeft } = answerIn(events);
    expect(questionsLeft).toBe(19);
    expect(turn).toMatchObject({ outcome: "ANSWERED", question: "What did S1 build?", answer: "S1 built the order page [p1]." });
    expect(turn.students).toEqual([{ label: "S1", studentId: ids[0], name: "Asha Verma" }]);
    expect(turn.proof).toEqual([expect.objectContaining({ label: "p1", studentId: ids[0], title: expect.any(String), quote: expect.any(String) })]);

    // The AI service must be able to read what was saved.
    const next = answerIn(dataOf(await api.ask(jobId, { ...question, threadId })));
    expect(next.threadId).toBe(threadId);
    const { thread } = dataOf(await api.thread(jobId));
    expect([thread?.id, thread?.turns.length]).toEqual([threadId, 2]);
    expect(thread?.turns[0]).toEqual(turn);
  });

  it("refuses before it answers, and doesn't count that", async () => {
    const { jobId, ids } = await addClass();
    for (const wrong of [{}, { message: "  " }, { message: "x".repeat(501) }, { message: "Hi", threadId: "$" }]) {
      expect(codeOf(await api.ask(jobId, wrong))).toEqual([400, "INVALID"]);
    }
    expect(codeOf(await api.ask("nothing", question))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await api.thread("nothing"))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await api.ask(jobId, { ...question, threadId: "of-someone-else" }))).toEqual([404, "NOT_FOUND"]);
    await db.collection("runs").updateOne({}, { $set: { status: "FAILED" } });
    expect(codeOf(await api.ask(jobId, question))).toEqual([409, "CONFLICT"]);
    process.env.AI_SERVICE_URL = "http://127.0.0.1:9";
    expect(codeOf(await api.ask(jobId, question))).toEqual([503, "UNAVAILABLE"]);
    expect(await left(jobId)).toBe(20);
    signedIn.user = { id: ids[0], role: "STUDENT" };
    expect(codeOf(await api.ask(jobId, question))).toEqual([403, "FORBIDDEN"]);
    expect(codeOf(await api.thread(jobId))).toEqual([403, "FORBIDDEN"]);
  });

  it("ends with an error line when the model fails, and gives the question back", async () => {
    const { jobId } = await addClass();
    const events = dataOf(await api.ask(jobId, { message: "Is Asha busy?" }));
    expect(events[events.length - 1]).toMatchObject({ type: "error", message: expect.any(String) });
    expect(await left(jobId)).toBe(20);
    expect(await db.collection("assistantThreads").countDocuments()).toBe(0);
  });

  it("allows 20 questions in 24 hours for each officer", async () => {
    const { jobId } = await addClass();
    answerIn(dataOf(await api.ask(jobId, question)));
    const hits = Array.from({ length: 19 }, (_, id) => ({ id: String(id), at: new Date() }));
    await db.collection("rateLimits").updateOne({ _id: /^assistant:/ as never }, { $push: { hits: { $each: hits } } } as never);

    const refused = await api.ask(jobId, question);

    expect(codeOf(refused)).toEqual([429, "RATE_LIMITED"]);
    expect(JSON.stringify(refused.body)).toMatch(/You have asked 20 questions in 24 hours/);
    expect(await left(jobId)).toBe(0);
    signedIn.user = { id: new ObjectId().toString(), role: "ADMIN" };
    expect(dataOf(await api.thread(jobId))).toMatchObject({ thread: null, questionsLeft: 20, starters: ["Who used React in real work?", expect.any(String), "What if React becomes good to have?"] });
  });

  it("forgets an answer when its resume, its student or its officer goes", async () => {
    const { jobId, ids } = await addClass();
    const ask = async () => answerIn(dataOf(await api.ask(jobId, question)));
    const turns = async () => dataOf(await api.thread(jobId)).thread?.turns.length ?? 0;
    const password = { passwordHash: await hash("made-up-password", 4), sessionVersion: 0 };
    await ask();
    await assistantThreadRepository.removeOfResume(`resume-${ids[1]}`);
    expect(await turns()).toBe(1);
    await assistantThreadRepository.removeOfResume(`resume-${ids[0]}`);
    expect(await turns()).toBe(0);

    await ask();
    await db.collection("users").updateOne({ _id: new ObjectId(ids[0]) }, { $set: password });
    await deleteAccount(ids[0], "made-up-password");
    expect(JSON.stringify(await db.collection("assistantThreads").find().toArray())).not.toContain(ids[0]);

    const admin = { role: "ADMIN", email: "o@college.example", name: "Officer", createdAt: new Date(), updatedAt: new Date(), ...password };
    await db.collection("users").insertMany([{ ...admin, _id: new ObjectId(officer) }, { ...admin, _id: new ObjectId(), email: "p@college.example" }]);
    await deleteAccount(officer, "made-up-password");
    expect(await db.collection("assistantThreads").countDocuments({ officerId: officer })).toBe(0);
  });
});
