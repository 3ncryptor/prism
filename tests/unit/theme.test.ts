import { buildThemeCookie, readTheme } from "@/lib/theme";

test("only a known theme is used, anything else follows the computer", () => {
  expect(readTheme("dark")).toBe("dark");
  expect(readTheme('dark"><script>')).toBe("system");
  expect(readTheme(undefined)).toBe("system");
});

test("the cookie can be read back", () => {
  expect(buildThemeCookie("light")).toMatch(/^theme=light; path=\/; max-age=\d+; samesite=lax$/);
});
