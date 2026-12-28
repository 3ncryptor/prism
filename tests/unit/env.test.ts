import { getMongoUri, getRedisUrl } from "@/lib/config/env";

const ENV_KEYS = ["MONGODB_URI", "REDIS_URL"] as const;

function setTestEnv(vars: Partial<Record<(typeof ENV_KEYS)[number], string>>) {
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, vars);
}

describe("env getters", () => {
  const originalEnv = { ...process.env };

  afterAll(() => {
    Object.assign(process.env, originalEnv);
  });

  it("getMongoUri throws a clear error when missing, without requiring any other var", () => {
    setTestEnv({});

    expect(() => getMongoUri()).toThrow(/MONGODB_URI/);
  });

  it("getMongoUri returns the value when set, independent of REDIS_URL", () => {
    setTestEnv({ MONGODB_URI: "mongodb://localhost:27017/test" });

    expect(getMongoUri()).toBe("mongodb://localhost:27017/test");
  });

  it("getRedisUrl throws when missing", () => {
    setTestEnv({});

    expect(() => getRedisUrl()).toThrow(/REDIS_URL/);
  });
});
