/**
 * The one shape every email has. Mail apps drop outside styles and scripts, so the look is
 * written on each element. The style block only adds dark mode, where a mail app allows it.
 * Outlook on Windows ignores padding on links, so the button is a table cell with its own padding there.
 */
export interface EmailContent {
  title: string;
  /** The line an inbox shows beside the subject. */
  preview: string;
  body: string;
  button: string;
  url: string;
  /** How long the link works. */
  expiry: string;
  /** What to do if this email was not expected. */
  notYou: string;
}

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const DARK_STYLES = `
  @media (prefers-color-scheme: dark) {
    .ground { background: #08090b !important; }
    .card { background: #15171b !important; }
    .ink { color: #f1f2f5 !important; }
    .soft { color: #a8adb8 !important; }
    .button { background: #eceef2 !important; color: #111215 !important; }
    .rule { border-color: #2b2e35 !important; }
    .link { color: #a3b8ff !important; }
  }`;

export function buildEmailHtml(content: EmailContent): string {
  const url = escapeHtml(content.url);
  // Pictures come from the site the link opens. Without them the email still reads the same.
  const pictures = `${new URL(content.url).origin}/email`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${content.title}</title>
<style>${DARK_STYLES}
</style>
<!--[if mso]><style>body, table, td, h1, p, a, span { font-family: 'Segoe UI', Arial, sans-serif !important; }</style><![endif]-->
</head>
<body class="ground" style="margin: 0; padding: 0; background: #eceef1;">
<div style="display: none; max-height: 0; overflow: hidden;">${content.preview}</div>
<table role="presentation" class="ground" width="100%" cellpadding="0" cellspacing="0" style="background: #eceef1;">
<tr><td align="center" style="padding: 40px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 520px; font-family: ${FONT};">
<tr><td style="padding: 0 0 16px;">
  <img src="${pictures}/logo.png" width="32" height="32" alt="" style="display: inline-block; vertical-align: middle; border: 0;">
  <span class="ink" style="font-size: 16px; line-height: 24px; font-weight: 600; letter-spacing: -0.2px; color: #14161b; vertical-align: middle; padding-left: 8px;">Prism</span>
</td></tr>
<tr><td class="card" style="background: #ffffff; border-radius: 20px; padding: 32px;">
  <img src="${pictures}/dots.png" width="456" alt="" style="display: block; width: 100%; height: auto; border: 0; margin: 0 0 32px;">
  <h1 class="ink" style="font-size: 24px; line-height: 32px; font-weight: 600; letter-spacing: -0.5px; color: #14161b; margin: 0 0 8px;">${content.title}</h1>
  <p class="soft" style="font-size: 16px; line-height: 24px; color: #545a66; margin: 0 0 24px;">${content.body}</p>
  <table role="presentation" cellpadding="0" cellspacing="0"><tr><td class="button" bgcolor="#17191f" style="background: #17191f; border-radius: 12px; mso-padding-alt: 12px 24px;">
    <a href="${url}" class="button" style="display: inline-block; background: #17191f; color: #ffffff; text-decoration: none; font-size: 16px; line-height: 24px; font-weight: 600; padding: 12px 24px; border-radius: 12px;">${content.button}</a>
  </td></tr></table>
  <p class="soft" style="font-size: 14px; line-height: 20px; color: #545a66; margin: 16px 0 0;">${content.expiry}</p>
  <div class="rule" style="border-top: 1px solid #e4e6ea; margin: 24px 0 16px; font-size: 0; line-height: 0;">&nbsp;</div>
  <p class="soft" style="font-size: 12px; line-height: 16px; color: #616875; margin: 0;">Button not working? Copy this link into your browser:<br><a href="${url}" class="link" style="color: #1b47d6; word-break: break-all;">${url}</a></p>
</td></tr>
<tr><td class="soft" style="padding: 16px 0 0; font-size: 12px; line-height: 16px; color: #545a66;">${content.notYou}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export function buildEmailText({ title, body, url, expiry, notYou }: EmailContent): string {
  return [title, body, url, expiry, notYou].join("\n\n");
}

function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
