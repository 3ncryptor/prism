/**
 * Creates an officer account: `npm run create-officer`.
 *
 * Asks for the email, name and password. Without a terminal, it reads
 * OFFICER_EMAIL, OFFICER_NAME and OFFICER_PASSWORD, or three lines from stdin
 * in that order. A password is never accepted as a command argument, because
 * those are saved in the shell's history.
 */
import "@/lib/config/loadEnv";
import { text } from "node:stream/consumers";
import { ZodError } from "zod";
import { closeMongoConnection, getDb } from "@/lib/db/client";
import { ensureIndexes } from "@/lib/db/indexes";
import { createOfficer, type OfficerInput } from "@/lib/services/officerService";
import { openTerminal } from "./askInTerminal";

async function askForOfficer(): Promise<OfficerInput> {
  const terminal = openTerminal();
  try {
    const email = await terminal.ask("Email: ");
    const name = await terminal.ask("Name: ");
    const password = await terminal.askHidden("Password (not shown): ");
    return { email: email.trim(), name, password };
  } finally {
    terminal.close();
  }
}

async function readInput(): Promise<OfficerInput> {
  const { OFFICER_EMAIL, OFFICER_NAME, OFFICER_PASSWORD } = process.env;
  if (OFFICER_EMAIL && OFFICER_NAME && OFFICER_PASSWORD) {
    return { email: OFFICER_EMAIL, name: OFFICER_NAME, password: OFFICER_PASSWORD };
  }
  if (process.stdin.isTTY) return askForOfficer();

  const [email = "", name = "", password = ""] = (await text(process.stdin)).split(/\r?\n/);
  return { email: email.trim(), name, password };
}

async function main() {
  const input = await readInput();
  await ensureIndexes(await getDb());
  await createOfficer(input);
  console.log("Officer account created. Sign in with the email and password you entered.");
}

main()
  .catch((error: unknown) => {
    if (error instanceof ZodError) console.error(error.issues.map((issue) => issue.message).join("\n"));
    else console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeMongoConnection);
