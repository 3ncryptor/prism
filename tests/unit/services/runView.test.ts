import { toRunView } from "@/lib/services/runService";
import type { QueueJob } from "@/lib/schemas/queueJob";
import type { Run } from "@/lib/schemas/run";

const NOW = new Date("2026-12-29T10:00:00Z");
const run: Run = {
  _id: "run-1", jobId: "job-1", checklistVersion: 2, status: "RUNNING", isPublished: false,
  createdAt: NOW, createdBy: "officer-1", usesAi: true, students: 3, withoutResume: 1,
};
const job = (fields: Partial<QueueJob>): QueueJob => ({
  _id: "q", key: "run.match:run-1", type: "run.match", payload: {}, studentId: null, state: "RUNNING", stage: null,
  progress: {}, attempts: 1, claim: 1, leaseUntil: null, slot: 1, runAfter: NOW, waitReason: null, error: null,
  restartAskedAt: null, createdAt: NOW, updatedAt: NOW, finishedAt: null, ...fields,
});

describe("toRunView", () => {
  it.each([
    [null, "STARTING"],
    ["PLACING", "STARTING"],
    // AI first reads made-up resumes with known answers.
    ["CHECKING", "READING"],
    ["READING", "READING"],
    ["RANKING", "RANKING"],
  ])("shows the runner's stage %s as %s", (stage, expected) => {
    expect(toRunView(run, job({ stage }), {}).stage).toBe(expected);
  });

  it("counts what AI has read from the results, and leaves out what it never had to read", () => {
    const { reading } = toRunView(run, job({}), { READ: 4, NOT_READ: 1, WAITING: 5, CODE: 9 });
    expect(reading).toEqual({ total: 10, read: 4, notRead: 1 });
  });

  it.each([
    ["QuotaReached", "LIMIT"],
    ["AI_DOWN", "AI_DOWN"],
    ["ModelBusy", "BUSY"],
    ["AI_CHECK_FAILED", "AI_CHECK"],
  ])("says why a run stands still: %s", (waitReason, reason) => {
    const view = toRunView(run, job({ state: "WAITING", waitReason }), {});
    expect(view.pause).toEqual({ reason, until: NOW });
    expect(toRunView(run, job({ waitReason }), {}).pause).toBeNull();
  });

  it("stays done while AI still picks proof, and never shows who started it", () => {
    const view = toRunView({ ...run, status: "DONE" }, job({ stage: "PROVING", state: "WAITING", waitReason: "ModelBusy" }), {});
    expect(view).toMatchObject({ stage: "DONE", pause: null, error: null });
    expect(view).not.toHaveProperty("createdBy");
  });

  it("passes on what is odd about a run, and older runs have nothing to say", () => {
    expect(toRunView(run, null, {}).warnings).toEqual([]);
    expect(toRunView({ ...run, warnings: ["MANY_FLAGGED"] }, null, {}).warnings).toEqual(["MANY_FLAGGED"]);
  });

  it("always has words for a failed run", () => {
    expect(toRunView({ ...run, status: "FAILED" }, null, {}).error).toBe("Something went wrong. Start the run again.");
  });
});
