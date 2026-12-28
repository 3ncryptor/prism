// Prints every .html file in the given folders to a PDF beside it. Used to make test documents.
// Usage: node scripts/html-to-pdf.mjs <folder> [<folder> ...]
import { readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const TABS = 3; // more would need too much memory on a small laptop

const waiting = [];
for (const folder of process.argv.slice(2)) {
  const names = (await readdir(folder)).filter((name) => name.endsWith(".html")).sort();
  waiting.push(...names.map((name) => path.resolve(folder, name)));
}
const total = waiting.length;

// Chrome writes the time into every file. A fixed one means the same page gives the same bytes.
function withoutDates(pdf) {
  const text = pdf.toString("latin1");
  return Buffer.from(text.replace(/(\/(?:CreationDate|ModDate) \(D:)\d{14}/g, "$120270101000000"), "latin1");
}

async function printUntilDone(browser) {
  const tab = await browser.newPage();
  for (let file = waiting.pop(); file; file = waiting.pop()) {
    await tab.goto(pathToFileURL(file).href);
    const pdf = await tab.pdf({ format: "A4", printBackground: true });
    await writeFile(file.replace(/\.html$/, ".pdf"), withoutDates(pdf));
  }
}

const browser = await chromium.launch();
try {
  await Promise.all(Array.from({ length: TABS }, () => printUntilDone(browser)));
  console.log(`${total} PDFs`);
} finally {
  await browser.close();
}
