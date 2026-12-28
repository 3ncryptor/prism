/**
 * Creates an officer account: `npm run create-officer`.
 *
 * Asks for the email, name and password. Without a terminal, it reads
 * OFFICER_EMAIL, OFFICER_NAME and OFFICER_PASSWORD, or three lines from stdin
 * in that order. A password is never accepted as a command argument, because
 * those are saved in the shell's history.
 */
import "@/lib/config/loadEnv";
import { createInterface } from "node:readline/promises";
import { text } from "node:stream/consumers";
import { Writable } from "node:stream";
import { ZodError } from "zod";
import { closeMongoConnection, getDb } from "@/lib/db/client";
import { ensureIndexes } from "@/lib/db/indexes";
import { createOfficer, type OfficerInput } from "@/lib/services/officerService";

async function askInTerminal(): Promise<OfficerInput> {
  let isHidden = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!isHidden) process.stdout.write(chunk);
      done();
    },
  });
  const terminal = createInterface({ input: process.stdin, output, terminal: true });
  try {
    const email = await terminal.question("Email: ");
    const name = await terminal.question("Name: ");
    process.stdout.write("Password (not shown): ");
    isHidden = true;
    const password = await terminal.question("");
    process.stdout.write("\n");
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
  if (process.stdin.isTTY) return askInTerminal();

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
