import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { expect, type Page } from "@playwright/test";

/** The newest link of this kind in the server's log, where emails go when SMTP is not set up. */
export async function latestEmailLink(page: "verify-email" | "reset-password" | "join"): Promise<string> {
  const pattern = new RegExp(`https?://[^\\s"']+/${page}\\?token=[0-9a-f]{64}`, "g");
  let link: string | undefined;
  await expect
    .poll(async () => {
      link = (await readFile(process.env.E2E_SERVER_LOG!, "utf8")).match(pattern)?.at(-1);
      return link;
    })
    .toBeTruthy();
  return link!;
}

export async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function createOfficer(email: string, password: string): Promise<void> {
  await promisify(execFile)(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/add-user.ts"], {
    env: { ...process.env, USER_ROLE: "ADMIN", USER_EMAIL: email, USER_NAME: "Test Officer", USER_PASSWORD: password },
  });
}
