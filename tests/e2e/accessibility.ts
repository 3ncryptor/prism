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
  // Run through the debugger, because our content policy blocks an added script tag.
  await page.evaluate(axe.source);
  const { violations } = await page.evaluate((tags) => window.axe.run({ runOnly: tags }), WCAG_22_AA);
  expect(violations.flatMap((rule) => rule.nodes.map((node) => `${rule.id}: ${node.html}`)), name).toEqual([]);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
}

declare global {
  interface Window {
    axe: typeof axe;
  }
}
