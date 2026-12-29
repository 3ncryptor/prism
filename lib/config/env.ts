/**
 * Each function checks only the variable it needs, when it is called.
 * Nothing runs at import time, so `next build` needs no secrets.
 */

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(
      `Missing required environment variable: ${key}. See .env.example.`,
    );
  }
  return value;
}

export function getMongoUri(): string {
  return requireEnv("MONGODB_URI");
}

/** Which database of the cluster to use, so staging and production can share one. Undefined means the one in the address. */
export function getDatabaseName(): string | undefined {
  return process.env.MONGODB_DB || undefined;
}

const NOT_PRODUCTION = new Set(["local", "test"]);

/** `APP_ENV` decides when it is set, because the local container also runs with NODE_ENV=production. */
export function isProduction(): boolean {
  const appEnv = process.env.APP_ENV;
  return appEnv ? !NOT_PRODUCTION.has(appEnv) : process.env.NODE_ENV === "production";
}

/** Address of the Python service in ai/. */
export function getAiServiceUrl(): string {
  return requireEnv("AI_SERVICE_URL");
}

/** Signs calls to the AI service. While changing it, two are set with a comma between: the first one signs. */
export function getAiServiceSecret(): string {
  return requireEnv("AI_SERVICE_SECRET").split(",")[0];
}

/** Address used in verification and password-reset links. */
export function getAppBaseUrl(): string {
  return process.env.APP_BASE_URL || "http://localhost:3000";
}

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
}

/** Null when not configured: links are then written to the log instead of emailed. */
export function getSmtpConfig(): SmtpConfig | null {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return null;

  return {
    host,
    port: Number(process.env.SMTP_PORT) || 587,
    user,
    pass,
    from: process.env.SMTP_FROM || user,
  };
}

/** Null means any email address can sign up. */
export function getSignupAllowedEmailDomain(): string | null {
  return process.env.SIGNUP_EMAIL_DOMAIN || null;
}
