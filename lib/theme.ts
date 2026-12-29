/** Kept in a cookie, so the server can draw the first page in the right theme without a flash. */
export const THEME_COOKIE = "theme";
export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

const YEAR_IN_SECONDS = 365 * 24 * 60 * 60;

/** Anything unknown, including no cookie, follows the computer's setting. */
export function readTheme(value: string | undefined): Theme {
  return THEMES.find((theme) => theme === value) ?? "system";
}

export function buildThemeCookie(theme: Theme): string {
  return `${THEME_COOKIE}=${theme}; path=/; max-age=${YEAR_IN_SECONDS}; samesite=lax`;
}
