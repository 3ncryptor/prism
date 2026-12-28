import type { Db } from "mongodb";
import { after } from "next/server";
import { AiServiceError, getAiHealth } from "@/lib/ai-client/client";
import { signedHeaders } from "@/lib/ai-client/sign";
import { closeMongoConnection, getDb, resetMongoConnectionForTests } from "@/lib/db/client";
import { ensureIndexes } from "@/lib/db/indexes";
import { checkJob, enqueueJob, callRunner } from "@/lib/jobs/enqueue";
import { startAiService } from "../aiService";
import { startMongoContainer } from "../mongoContainer";

jest.mock("next/server", () => ({ after: jest.fn() }));

const SECRET = "a".repeat(32);
const SYSTEM = { id: "system", role: "SYSTEM" } as const;

describe("web app and the real AI service", () => {
  const originalEnv = { ...process.env };
  const cleanUp: (() => Promise<void>)[] = [];
  let db: Db;

  beforeAll(async () => {
    const mongo = await startMongoContainer();
    cleanUp.push(mongo.stop);
    const settings = { MONGODB_URI: `${mongo.uri}/prism-contract?directConnection=true`, AI_SERVICE_SECRET: SECRET };
    const service = await startAiService(settings);
    cleanUp.push(service.stop);
    Object.assign(process.env, settings, { AI_SERVICE_URL: service.url });
    resetMongoConnectionForTests();
    db = await getDb();
    cleanUp.push(closeMongoConnection);
    await ensureIndexes(db);
  }, 120_000);

  afterAll(async () => {
    for (const stop of cleanUp.reverse()) await stop();
    process.env = originalEnv;
  }, 30_000);

  it("reads the health answer", async () => {
    await expect(getAiHealth()).resolves.toEqual({ status: "ok", database: "ok" });
  });

  it("saves a job, starts the runner after the response, and shows it finished", async () => {
    const { isNew } = await enqueueJob({ key: "contract:1", type: "test.count", payload: { count: 3, pause: 0 } });
    expect(isNew).toBe(true);
    await expect(checkJob("contract:1")).resolves.toMatchObject({ state: "WAITING" });

    const afterResponse = jest.mocked(after).mock.calls[0][0] as () => Promise<void>;
    await afterResponse();

    await expect(checkJob("contract:1")).resolves.toMatchObject({ state: "DONE", error: null });
    const total = await db.collection("testResults").findOne({ run: "contract:1", n: "total" });
    expect(total).toMatchObject({ value: 5 });
  });

  it("shows a job of an unknown type as failed, with its reason", async () => {
    await enqueueJob({ key: "contract:2", type: "nobody.knows", payload: {} });
    await callRunner();

    await expect(checkJob("contract:2")).resolves.toMatchObject({
      state: "FAILED",
      error: { code: "UNKNOWN_JOB_TYPE" },
    });
  });

  it("is refused with another secret, and when a call is sent twice", async () => {
    process.env.AI_SERVICE_SECRET = "b".repeat(32);
    await expect(callRunner()).rejects.toMatchObject({ code: "UNAUTHENTICATED", status: 401 });
    await expect(callRunner()).rejects.toThrow(AiServiceError);
    process.env.AI_SERVICE_SECRET = SECRET;

    const path = "/internal/jobs/run";
    const headers = signedHeaders(SECRET, { method: "POST", path, body: "", actor: SYSTEM });
    const send = () => fetch(new URL(path, process.env.AI_SERVICE_URL), { method: "POST", headers });
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(401);
  });
});
