import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import axe from "axe-core";

const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Every screen is checked in these four. */
export const LOOKS = (["light", "dark"] as const).flatMap((colorScheme) =>
  [390, 1280].map((width) => ({ colorScheme, viewport: { width, height: 844 } })),
);

/** WCAG 2.2 AA, and nothing that scrolls sideways. */
export async function expectAccessible(page: Page, name: string): Promise<void> {
  // Otherwise this would check the grey lines and not the page.
  await expect(page.locator("[data-loading]")).toHaveCount(0);
  // A menu that is still fading in has pale text for a moment.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((one) => one.effect?.getTiming().iterations !== Infinity).map((one) => one.finished)));
  // Run through the debugger, because our content policy blocks an added script tag.
  await page.evaluate(axe.source);
  const { violations } = await page.evaluate((tags) => window.axe.run({ runOnly: tags }), WCAG_22_AA);
  expect(violations.flatMap((rule) => rule.nodes.map((node) => `${rule.id}: ${node.html}`)), name).toEqual([]);

  // To look at every screen: E2E_PICTURES=<folder> npm run test:e2e
  const folder = process.env.E2E_PICTURES;
  if (folder) {
    const scheme = await page.evaluate(() => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
    const file = `${name.replace(/[^a-z0-9]+/gi, "-").slice(0, 60)}-${page.viewportSize()?.width}-${scheme}.png`;
    await page.screenshot({ path: join(folder, file) });
  }

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
}

declare global {
  interface Window {
    axe: typeof axe;
  }
}
