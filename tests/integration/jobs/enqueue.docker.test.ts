import type { Db } from "mongodb";
import { after } from "next/server";
import { closeMongoConnection, getDb, resetMongoConnectionForTests } from "@/lib/db/client";
import { ensureIndexes } from "@/lib/db/indexes";
import { jobQueueRepository } from "@/lib/db/repositories/jobQueueRepository";
import { checkJob, enqueueJob, QueueFullError } from "@/lib/jobs/enqueue";
import { startMongoContainer } from "../mongoContainer";

jest.mock("next/server", () => ({ after: jest.fn() }));

const LONG_AGO = new Date(0);

describe("job queue, web side (real MongoDB via Docker)", () => {
  const originalUri = process.env.MONGODB_URI;
  let stop: () => Promise<void>;
  let db: Db;

  beforeAll(async () => {
    const mongo = await startMongoContainer();
    stop = mongo.stop;
    process.env.MONGODB_URI = `${mongo.uri}/prism-jobs?directConnection=true`;
    resetMongoConnectionForTests();
    db = await getDb();
    await ensureIndexes(db);
  }, 120_000);

  afterAll(async () => {
    await closeMongoConnection();
    process.env.MONGODB_URI = originalUri;
    await stop();
  }, 30_000);

  beforeEach(async () => {
    await db.collection("jobQueue").deleteMany({});
    jest.mocked(after).mockClear();
  });

  const jobs = () => db.collection("jobQueue");
  const add = (key: string, studentId?: string) => enqueueJob({ key, type: "test.count", payload: {}, studentId });

  it("saves every field the Python side expects", async () => {
    await enqueueJob({ key: "k", type: "test.count", payload: { text: "$key" }, studentId: "s1" });

    expect(await jobs().findOne({ key: "k" })).toEqual({
      _id: expect.any(String),
      key: "k",
      type: "test.count",
      payload: { text: "$key" },
      studentId: "s1",
      state: "WAITING",
      stage: null,
      progress: {},
      attempts: 0,
      claim: 0,
      leaseUntil: null,
      slot: null,
      runAfter: expect.any(Date),
      waitReason: null,
      error: null,
      restartAskedAt: null,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
      finishedAt: null,
    });
    expect(after).toHaveBeenCalledTimes(1);
  });

  it("adds one job when the same key is sent many times at once, and never resets it", async () => {
    const added = await Promise.all(Array.from({ length: 10 }, () => add("same")));
    expect(added.filter((result) => result.isNew)).toHaveLength(1);

    await jobs().updateOne({ key: "same" }, { $set: { state: "DONE", claim: 4 } });
    const again = await add("same");

    expect(again).toMatchObject({ isNew: false, job: { state: "DONE" } });
    expect(await jobs().countDocuments()).toBe(1);
    expect(await jobs().findOne({ key: "same" })).toMatchObject({ state: "DONE", claim: 4 });
  });

  it("allows two waiting jobs per student", async () => {
    await add("a", "s1");
    await add("b", "s1");

    await expect(add("c", "s1")).rejects.toThrow(QueueFullError);
    await expect(add("b", "s1")).resolves.toMatchObject({ isNew: false });
    await expect(add("c", "s2")).resolves.toMatchObject({ isNew: true });
  });

  it("refuses new work when 200 jobs wait", async () => {
    await jobs().insertMany(Array.from({ length: 200 }, (_, i) => ({ key: `old${i}`, state: "WAITING" })));

    await expect(add("one-more")).rejects.toThrow(QueueFullError);
  });

  it("restarts the runner once when many pages check a job that waits", async () => {
    await add("waits");
    jest.mocked(after).mockClear();

    await Promise.all(Array.from({ length: 20 }, () => checkJob("waits")));

    expect(after).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["is running", { state: "RUNNING", leaseUntil: new Date(Date.now() + 60_000) }, 0],
    ["has an expired lease", { state: "RUNNING", leaseUntil: LONG_AGO }, 1],
    ["waits for a later time", { state: "WAITING", runAfter: new Date(Date.now() + 60_000) }, 0],
    ["was restarted long ago", { state: "WAITING", runAfter: LONG_AGO, restartAskedAt: LONG_AGO }, 1],
    ["is done", { state: "DONE" }, 0],
  ])("when a job %s, checking it starts the right number of runners", async (_name, fields, runners) => {
    await add("job");
    await jobs().updateOne({ key: "job" }, { $set: fields });
    jest.mocked(after).mockClear();

    await checkJob("job");

    expect(after).toHaveBeenCalledTimes(runners);
  });

  it("puts only a failed job back, and keeps its progress and claim number", async () => {
    await add("failed");
    expect(await jobQueueRepository.retryFailed("failed")).toBe(false);
    const error = { code: "X", message: "x" };
    await jobs().updateOne({ key: "failed" }, { $set: { state: "FAILED", attempts: 3, claim: 3, error, progress: { done: 2 } } });

    expect(await jobQueueRepository.retryFailed("failed")).toBe(true);

    expect(await jobs().findOne({ key: "failed" })).toMatchObject({
      state: "WAITING",
      attempts: 0,
      claim: 3,
      error: null,
      progress: { done: 2 },
      finishedAt: null,
    });
  });

  it("returns null for a job that does not exist", async () => {
    await expect(checkJob("nothing")).resolves.toBeNull();
  });
});
