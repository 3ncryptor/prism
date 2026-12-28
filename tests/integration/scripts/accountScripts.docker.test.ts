import { spawn } from "node:child_process";
import bcrypt from "bcryptjs";
import type { Db } from "mongodb";
import { startTestDatabase } from "../testDatabase";

interface Run {
  code: number | null;
  output: string;
}

describe("account scripts (real MongoDB via Docker)", () => {
  let db: Db;
  let uri: string;
  let stop: () => Promise<void>;

  beforeAll(async () => ({ db, uri, stop } = await startTestDatabase()), 120_000);
  afterAll(async () => stop(), 30_000);
  beforeEach(async () => void (await db.collection("users").deleteMany({})));

  function run(script: string, env: Record<string, string>, input = ""): Promise<Run> {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ["node_modules/tsx/dist/cli.mjs", script], {
        env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "development", APP_ENV: "", MONGODB_URI: uri, ...env },
      });
      let output = "";
      child.stdout.on("data", (chunk) => (output += chunk));
      child.stderr.on("data", (chunk) => (output += chunk));
      child.on("error", reject);
      child.on("close", (code) => resolve({ code, output }));
      child.stdin.end(input);
    });
  }

  const officer = { OFFICER_EMAIL: "meera@college.example", OFFICER_NAME: "Meera", OFFICER_PASSWORD: "a-long-password" };

  it.each<Record<string, string>>([{ NODE_ENV: "production" }, { APP_ENV: "production" }])(
    "seed refuses to run with %j and changes nothing",
    async (env) => {
      const { code, output } = await run("scripts/seed.ts", env);
      expect(code).not.toBe(0);
      expect(output).toMatch(/does not run in production/);
      expect(await db.collection("users").countDocuments()).toBe(0);
    },
    30_000,
  );

  it("seed prints a working random password for each account, once, and never the old known one", async () => {
    const { code, output } = await run("scripts/seed.ts", { APP_ENV: "local" });
    expect(code).toBe(0);

    const users = await db.collection("users").find({}).toArray();
    expect(users).toHaveLength(4);
    for (const user of users) {
      const row = output.split("\n").filter((line) => line.includes(user.email));
      expect(row).toHaveLength(1);
      const password = row[0].match(/[\w-]{24}/)![0];
      expect(await bcrypt.compare(password, user.passwordHash)).toBe(true);
      expect(await bcrypt.compare("prism-dev-password", user.passwordHash)).toBe(false);
    }
  }, 30_000);

  it("create-officer makes an officer from environment values and doesn't print the password", async () => {
    const { code, output } = await run("scripts/create-officer.ts", { ...officer, NODE_ENV: "production" });
    expect(output).toMatch(/created/);
    expect(code).toBe(0);
    expect(output).not.toContain(officer.OFFICER_PASSWORD);

    const user = await db.collection("users").findOne({ email: officer.OFFICER_EMAIL });
    expect(user).toMatchObject({ role: "ADMIN", name: "Meera" });
    expect(await bcrypt.compare(officer.OFFICER_PASSWORD, user!.passwordHash)).toBe(true);
  }, 30_000);

  it("create-officer reads stdin, and refuses an email that is taken", async () => {
    const input = "meera@college.example\nMeera\na-long-password\n";
    expect((await run("scripts/create-officer.ts", {}, input)).code).toBe(0);

    const second = await run("scripts/create-officer.ts", {}, input);
    expect(second.code).not.toBe(0);
    expect(second.output).toMatch(/already exists/);
  }, 30_000);

  it("create-officer refuses a short password", async () => {
    const { code, output } = await run("scripts/create-officer.ts", { ...officer, OFFICER_PASSWORD: "short" });
    expect(code).not.toBe(0);
    expect(output).toMatch(/at least 8/);
  }, 30_000);
});
