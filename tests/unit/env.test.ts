import { getMongoUri, isProduction } from "@/lib/config/env";

const ENV_KEYS = ["MONGODB_URI", "APP_ENV", "NODE_ENV"] as const;

function setTestEnv(vars: Partial<Record<(typeof ENV_KEYS)[number], string>>) {
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, vars);
}

describe("env getters", () => {
  const originalEnv = { ...process.env };

  afterAll(() => {
    Object.assign(process.env, originalEnv);
  });

  it("getMongoUri throws a clear error when missing", () => {
    setTestEnv({});

    expect(() => getMongoUri()).toThrow(/MONGODB_URI/);
  });

  it("getMongoUri returns the value when set", () => {
    setTestEnv({ MONGODB_URI: "mongodb://localhost:27017/test" });

    expect(getMongoUri()).toBe("mongodb://localhost:27017/test");
  });

  it.each([
    [{ NODE_ENV: "production" }, true],
    [{ APP_ENV: "production", NODE_ENV: "development" }, true],
    [{ APP_ENV: "prod" }, true],
    [{ APP_ENV: "local", NODE_ENV: "production" }, false],
    [{ NODE_ENV: "development" }, false],
    [{}, false],
  ])("isProduction for %j is %s", (vars, expected) => {
    setTestEnv(vars);

    expect(isProduction()).toBe(expected);
  });
});
