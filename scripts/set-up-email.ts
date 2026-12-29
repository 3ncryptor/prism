/**
 * Lets the live site send email: `npm run email:setup`.
 *
 * Asks for a Gmail address and its app password, sends that address a sample email, and only when
 * that worked saves the settings on Vercel and deploys again. The password goes straight to Google
 * and Vercel. It is never shown, logged or written to a file.
 */
import { spawn } from "node:child_process";
import { z } from "zod";
import { SmtpEmailProvider } from "@/lib/email/smtpEmailProvider";
import type { SmtpConfig } from "@/lib/config/env";
import { openTerminal, type Terminal } from "./askInTerminal";

const LIVE_SITE = "https://prism-nu-rosy.vercel.app";
const HOST = process.env.SMTP_HOST || "smtp.gmail.com";
const PORT = Number(process.env.SMTP_PORT) || 465;

const answersSchema = z.object({
  user: z.email("Enter a full email address"),
  // Google shows it in four groups, with spaces that are not part of it.
  pass: z
    .string()
    .transform((text) => text.replace(/\s/g, ""))
    .pipe(z.string().length(16, "An app password has 16 letters. This is not your normal Gmail password")),
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .transform((text) => text.replace(/^@/, ""))
    .pipe(z.union([z.literal(""), z.string().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, "Enter a domain such as college.edu.in")])),
});
type Answers = z.infer<typeof answersSchema>;

async function askAll(terminal: Terminal): Promise<Answers> {
  const user = (await terminal.ask("Gmail address that sends the emails: ")).trim();
  const pass = await terminal.askHidden("App password (not shown): ");
  const domain = await terminal.ask("Only let this email domain sign up (press Enter for anyone): ");
  return answersSchema.parse({ user, pass, domain });
}

function vercel(args: string[], input?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    // The value goes in through stdin, because arguments can be read by other programs.
    const child = spawn("npx", ["vercel", ...args], { stdio: [input === undefined ? "ignore" : "pipe", "ignore", "pipe"] });
    let problem = "";
    child.stderr!.on("data", (chunk) => (problem += chunk));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`vercel ${args.slice(0, 3).join(" ")} failed.\n${problem.trim()}`))));
    child.stdin?.end(input);
  });
}

async function save(settings: Record<string, string>): Promise<void> {
  for (const [name, value] of Object.entries(settings)) {
    await vercel(["env", "add", name, "--environment", "production", "--force", "--yes"], value);
    console.log(`Saved ${name}`);
  }
}

async function main(): Promise<void> {
  if (!process.stdin.isTTY) throw new Error("Run this in a terminal, so that the password can be typed without showing it.");
  const terminal = openTerminal();
  try {
    await vercel(["project", "inspect"]);
    const { user, pass, domain } = await askAll(terminal);
    const config: SmtpConfig = { host: HOST, port: PORT, user, pass, from: `Prism <${user}>` };

    console.log(`Sending a sample email to ${user}…`);
    await new SmtpEmailProvider(config).sendVerificationEmail(user, `${LIVE_SITE}/verify-email?token=sample`);
    const answer = await terminal.ask("Sent. Its button leads nowhere, it is only a sample. Did it arrive? Look in spam too. (y/n) ");
    if (!/^y(es)?$/i.test(answer.trim())) throw new Error("Nothing was saved.");

    await save({
      SMTP_HOST: config.host,
      SMTP_PORT: String(config.port),
      SMTP_USER: config.user,
      SMTP_FROM: config.from,
      SMTP_PASS: config.pass,
      ...(domain && { SIGNUP_EMAIL_DOMAIN: domain }),
    });
    console.log("Deploying the live site again. This takes about 3 minutes…");
    await vercel(["redeploy", LIVE_SITE, "--environment", "production"]);
    console.log(`Done. ${LIVE_SITE} can send email now.`);
  } finally {
    terminal.close();
  }
}

function explain(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues.map(({ message }) => message).join("\n");
  if (error instanceof Error && "code" in error && error.code === "EAUTH") {
    return "Gmail refused the login. Check the address, and make a new app password at https://myaccount.google.com/apppasswords. Nothing was saved.";
  }
  return error instanceof Error ? error.message : String(error);
}

main().catch((error: unknown) => {
  console.error(explain(error));
  process.exitCode = 1;
});
