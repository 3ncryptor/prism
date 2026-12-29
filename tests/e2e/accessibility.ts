import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import axe from "axe-core";

const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Every screen is checked in these four. */
export const LOOKS = (["light", "dark"] as const).flatMap((colorScheme) =>
  [390, 1280].map((width) => ({ colorScheme, viewport: { width, height: 844 } })),
);

/** The type scale of app/globals.css, in pixels. */
const TEXT_SIZES = [12, 14, 16, 24, 32, 48];

/** At most one filled button, and only sizes of the type scale. */
async function expectClearHierarchy(page: Page, name: string): Promise<void> {
  const found = await page.evaluate(() => {
    const isShown = (element: Element) =>
      element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !element.closest('[role="dialog"], [role="alertdialog"]');
    const sizes = new Map<number, string>();
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const parent = texts.currentNode.parentElement;
      // The text in a drawing grows and shrinks with it.
      if (!parent || !texts.currentNode.textContent?.trim() || parent.closest("svg, script, style, [data-paper]") || !isShown(parent)) continue;
      sizes.set(parseFloat(getComputedStyle(parent).fontSize), parent.outerHTML.slice(0, 120));
    }
    return {
      mainButtons: [...document.querySelectorAll("button.bg-solid, a.bg-solid")].filter(isShown).map((one) => one.textContent),
      sizes: [...sizes],
    };
  });
  expect(found.mainButtons.length, `${name} has one main action: ${found.mainButtons.join(", ")}`).toBeLessThanOrEqual(1);
  expect(
    found.sizes.filter(([size]) => !TEXT_SIZES.includes(size)),
    `${name} uses the type scale`,
  ).toEqual([]);
}

/** WCAG 2.2 AA, a clear order of importance, and nothing that scrolls sideways. */
export async function expectAccessible(page: Page, name: string): Promise<void> {
  // Otherwise this would check the grey lines and not the page.
  await expect(page.locator("[data-loading]")).toHaveCount(0);
  await expect(page.locator("h1"), `${name} has one main heading`).toHaveCount(1);
  await expect(page.locator("h1").locator("xpath=.."), `${name} shows its heading`).toHaveCSS("opacity", "1");
  // A menu that is still fading in has pale text for a moment.
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter((one) => one.effect?.getTiming().iterations !== Infinity)
        .map((one) => one.finished),
    ),
  );
  // Run through the debugger, because our content policy blocks an added script tag.
  await page.evaluate(axe.source);
  const { violations } = await page.evaluate((tags) => window.axe.run({ runOnly: tags }), WCAG_22_AA);
  expect(
    violations.flatMap((rule) => rule.nodes.map((node) => `${rule.id}: ${node.html}`)),
    name,
  ).toEqual([]);

  // To look at every screen: E2E_PICTURES=<folder> npm run test:e2e
  const folder = process.env.E2E_PICTURES;
  if (folder) {
    const scheme = await page.evaluate(() => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
    const file = `${name.replace(/[^a-z0-9]+/gi, "-").slice(0, 60)}-${page.viewportSize()?.width}-${scheme}.png`;
    await page.screenshot({ path: join(folder, file) });
  }

  await expectClearHierarchy(page, name);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
}

declare global {
  interface Window {
    axe: typeof axe;
  }
}
