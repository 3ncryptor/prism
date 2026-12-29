import { RESET_LINK_MINUTES } from "@/lib/config/passwordReset";
import { buildEmailHtml, buildEmailText, type EmailContent } from "@/lib/email/emailLayout";

export interface Email {
  subject: string;
  html: string;
  text: string;
}

export function buildPasswordResetEmail(url: string): Email {
  return build("Reset your Prism password", {
    title: "Choose a new password",
    preview: `The link works for ${RESET_LINK_MINUTES} minutes.`,
    body: "Someone asked to reset the password of your Prism account. If it was you, pick a new one here.",
    button: "Choose a new password",
    url,
    expiry: `This link works for ${RESET_LINK_MINUTES} minutes.`,
    notYou: "Not you? Ignore this email. Your password stays as it is.",
  });
}

export function buildVerificationEmail(url: string): Email {
  return build("Verify your Prism email", {
    title: "One tap and you're in",
    preview: "Confirm your email to finish your Prism account.",
    body: "Confirm that this is your email. Then upload your resume, and Prism checks it against every job that comes to campus.",
    button: "Verify my email",
    url,
    expiry: "This link works for 24 hours.",
    notYou: "Didn't sign up for Prism? Ignore this email.",
  });
}

/** The link works for 3 days (officerInviteService.ts). */
export function buildTeamInviteEmail(url: string): Email {
  return build("Join the placement team on Prism", {
    title: "You're invited to the placement team",
    preview: "Choose a password to start.",
    body: "Your college uses Prism to match students with jobs, and to show the resume line behind every match. Choose a password to start.",
    button: "Join the team",
    url,
    expiry: "This link works once, for 3 days.",
    notYou: "Don't know why you got this? Ignore it. No account is made until you choose a password.",
  });
}

function build(subject: string, content: EmailContent): Email {
  return { subject, html: buildEmailHtml(content), text: buildEmailText(content) };
}
