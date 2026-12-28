import { isProduction } from "@/lib/config/env";
import type { EmailProvider } from "@/lib/email/emailProvider";
import { logger } from "@/lib/logger";

/**
 * Used when SMTP is not configured. Locally the link goes to the log, so
 * sign-up and reset work without an email account. In production the link is
 * left out, because anyone who can read the log could use it.
 */
export class ConsoleEmailProvider implements EmailProvider {
  async sendPasswordResetEmail(_to: string, resetUrl: string): Promise<void> {
    logLink("password reset", resetUrl);
  }

  async sendVerificationEmail(_to: string, verifyUrl: string): Promise<void> {
    logLink("verification", verifyUrl);
  }

  async sendOfficerInviteEmail(_to: string, joinUrl: string): Promise<void> {
    logLink("officer invitation", joinUrl);
  }
}

function logLink(kind: string, url: string): void {
  if (isProduction()) {
    logger.error(`SMTP is not configured, so a ${kind} email was not sent`);
    return;
  }
  logger.info({ url }, `SMTP is not configured. Use this ${kind} link`);
}
