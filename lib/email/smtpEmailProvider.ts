import nodemailer, { type Transporter } from "nodemailer";
import { getSmtpConfig, type SmtpConfig } from "@/lib/config/env";
import {
  buildPasswordResetEmail,
  buildTeamInviteEmail,
  buildVerificationEmail,
  type Email,
} from "@/lib/email/emailTemplates";
import type { EmailProvider } from "@/lib/email/emailProvider";

/** Verified against nodemailer@10's own bundled types (dist/esm/nodemailer.d.ts). */
export class SmtpEmailProvider implements EmailProvider {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(config: SmtpConfig) {
    this.from = config.from;
    this.transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465,
      auth: { user: config.user, pass: config.pass },
    });
  }

  async sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
    await this.send(to, buildPasswordResetEmail(resetUrl));
  }

  async sendVerificationEmail(to: string, verifyUrl: string): Promise<void> {
    await this.send(to, buildVerificationEmail(verifyUrl));
  }

  async sendOfficerInviteEmail(to: string, joinUrl: string): Promise<void> {
    await this.send(to, buildTeamInviteEmail(joinUrl));
  }

  private async send(to: string, email: Email): Promise<void> {
    await this.transporter.sendMail({ from: this.from, to, ...email });
  }
}

export function createSmtpEmailProviderFromEnv(): SmtpEmailProvider | null {
  const config = getSmtpConfig();
  return config ? new SmtpEmailProvider(config) : null;
}
