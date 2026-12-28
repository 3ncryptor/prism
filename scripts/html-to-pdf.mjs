// Prints every .html file in a folder to a PDF beside it. Used to make test resumes.
// Usage: node scripts/html-to-pdf.mjs <folder>
import { readdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const folder = path.resolve(process.argv[2] ?? "");
const pages = (await readdir(folder)).filter((name) => name.endsWith(".html"));
const browser = await chromium.launch();
try {
  const tab = await browser.newPage();
  for (const name of pages) {
    const file = path.join(folder, name);
    await tab.goto(pathToFileURL(file).href);
    await tab.pdf({ path: file.replace(/\.html$/, ".pdf"), format: "A4", printBackground: true });
  }
  console.log(`${pages.length} PDFs`);
} finally {
  await browser.close();
}
