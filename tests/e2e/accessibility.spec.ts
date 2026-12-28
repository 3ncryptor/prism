import { expect, test, type Page } from "@playwright/test";
import axe from "axe-core";

const PAGES = ["/", "/sign-in", "/sign-up", "/forgot-password", "/reset-password?token=x", "/reset-password", "/verify-email", "/no-such-page"];
const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function findProblems(page: Page): Promise<string[]> {
  // Run through the debugger, because our content policy blocks an added script tag.
  await page.evaluate(axe.source);
  const { violations } = await page.evaluate((tags) => window.axe.run({ runOnly: tags }), WCAG_22_AA);
  return violations.flatMap((rule) => rule.nodes.map((node) => `${rule.id}: ${node.html}`));
}

for (const colorScheme of ["light", "dark"] as const) {
  for (const width of [390, 1280]) {
    test(`pages meet WCAG 2.2 AA and fit, ${colorScheme}, ${width} px`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ baseURL, colorScheme, viewport: { width, height: 844 } });
      const page = await context.newPage();
      for (const path of PAGES) {
        await page.goto(path);
        expect(await findProblems(page), path).toEqual([]);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
      }
      await context.close();
    });
  }
}

declare global {
  interface Window {
    axe: typeof axe;
  }
}
