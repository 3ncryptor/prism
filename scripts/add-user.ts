/**
 * Adds a student or someone on the placement team: `npm run user:add`.
 *
 * Asks for the person's name, email and password, then which database, and adds them after a yes.
 * Leave the password empty to get a random one, which is shown once. Without a terminal it reads USER_ROLE (STUDENT or ADMIN), USER_EMAIL, USER_NAME and
 * USER_PASSWORD, and uses the database in MONGODB_URI. A password is never accepted as a command
 * argument, because those are saved in the shell's history.
 */
import "@/lib/config/loadEnv";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import dotenv from "dotenv";
import type { Db } from "mongodb";
import { ZodError } from "zod";
import { closeMongoConnection, getDb } from "@/lib/db/client";
import { ensureIndexes } from "@/lib/db/indexes";
import { addUser, newUserSchema, type NewUser } from "@/lib/services/addUserService";
import { openTerminal, type Terminal } from "./askInTerminal";

const PLACES: Record<string, string> = { stagingDB: ".env.staging.local", prodDB: ".env.production.local", local: ".env" };
const RANDOM_BYTES = 12;

/** Asks again until the answer is one of the choices. */
async function choose(terminal: Terminal, question: string, choices: string[]): Promise<string> {
  for (;;) {
    const answer = (await terminal.ask(`${question} (${choices.join(" / ")}): `)).trim().toLowerCase();
    const choice = choices.find((name) => name.toLowerCase() === answer);
    if (choice) return choice;
  }
}

/** The file is the only source, so a setting left from another place can't send the user to the wrong database. */
function selectPlace(place: string): void {
  const file = PLACES[place];
  if (!existsSync(file)) throw new Error(`${file} is missing, so ${place} can't be reached.`);
  delete process.env.MONGODB_URI;
  delete process.env.MONGODB_DB;
  dotenv.config({ path: file, override: true, quiet: true });
}

const numberOrNull = (text: string) => (text.trim() ? Number(text) : null);

async function askForUser(terminal: Terminal): Promise<{ user: NewUser; isRandom: boolean }> {
  const name = await terminal.ask("Name: ");
  const email = await terminal.ask("Email: ");
  const typed = await terminal.askHidden("Password (not shown, or Enter for a random one): ");
  const account = { email, name, password: typed || randomBytes(RANDOM_BYTES).toString("base64url") };
  const kind = await choose(terminal, "Add them as", ["student", "team"]);
  if (kind === "team") return { user: { ...account, role: "ADMIN" }, isRandom: !typed };

  console.log("Press Enter to skip what you don't know. The student can fill it in.");
  const branch = (await terminal.ask("Branch, such as CSE: ")).trim().toUpperCase();
  const cgpa = numberOrNull(await terminal.ask("CGPA: "));
  const batch = numberOrNull(await terminal.ask("Year of graduation: "));
  return { user: { ...account, role: "STUDENT", branch: (branch || null) as never, cgpa, batch }, isRandom: !typed };
}

function explain(error: unknown): string {
  if (error instanceof ZodError) return error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`).join("\n");
  return error instanceof Error ? error.message : String(error);
}

async function openPlace(place: string): Promise<Db> {
  selectPlace(place);
  const db = await getDb();
  if (place !== "local" && db.databaseName !== place) {
    throw new Error(`${PLACES[place]} points to ${db.databaseName}, not ${place}. Nobody was added.`);
  }
  return db;
}

async function runInTerminal(): Promise<void> {
  const terminal = openTerminal();
  try {
    const { user, isRandom } = await askForUser(terminal);
    newUserSchema.parse(user);
    const db = await openPlace(await choose(terminal, "Which database", Object.keys(PLACES)));
    if ((await choose(terminal, `Add ${user.name.trim()} to ${db.databaseName}?`, ["y", "n"])) === "n") {
      console.log("Nobody was added.");
      return;
    }
    await ensureIndexes(db);
    const added = await addUser(user);
    console.log(`Added to ${db.databaseName}. ${added.email} can sign in now.`);
    if (isRandom) console.log(`Password, shown only once: ${user.password}`);
  } finally {
    terminal.close();
  }
}

async function runFromEnvironment(): Promise<void> {
  const { USER_ROLE: role = "", USER_EMAIL: email = "", USER_NAME: name = "", USER_PASSWORD: password = "" } = process.env;
  if (role !== "ADMIN" && role !== "STUDENT") throw new Error("Run this in a terminal, or set USER_ROLE to STUDENT or ADMIN.");
  await ensureIndexes(await getDb());
  await addUser(role === "ADMIN" ? { role, email, name, password } : { role, email, name, password, branch: null, cgpa: null, batch: null });
  console.log("Account created. Sign in with the email and password you gave.");
}

(process.env.USER_ROLE || !process.stdin.isTTY ? runFromEnvironment() : runInTerminal())
  .catch((error: unknown) => {
    console.error(explain(error));
    process.exitCode = 1;
  })
  .finally(closeMongoConnection);
