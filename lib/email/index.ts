import { createSmtpEmailProviderFromEnv } from "@/lib/email/smtpEmailProvider";
import { ConsoleEmailProvider } from "@/lib/email/consoleEmailProvider";
import type { EmailProvider } from "@/lib/email/emailProvider";

/**
 * Provider selection is an
 * environment-config change: SMTP_HOST/USER/PASS set
 * → real SMTP delivery; unset → console-logged dev fallback. No caller
 * needs to know which one is active.
 */
export function getEmailProvider(): EmailProvider {
  return createSmtpEmailProviderFromEnv() ?? new ConsoleEmailProvider();
}

export type { EmailProvider } from "@/lib/email/emailProvider";
