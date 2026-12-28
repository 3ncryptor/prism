import { readFileSync } from "node:fs";
import { pageOf, readPages } from "@/lib/files/findPages";

const PAGES = ["Asha Verma\nProjects\nBuilt the order\npage in React", "Skills\nPython, Docker, Git\nWrote “reports” in SQL for the whole of the college fest team"];

describe("pageOf", () => {
  it("finds a line although it wraps or its quote marks differ", () => {
    expect(pageOf("Built the order page in React", PAGES)).toBe(1);
    expect(pageOf('Wrote "reports" in SQL', PAGES)).toBe(2);
  });

  it("finds a long line by its start when a personal detail was taken out of its end", () => {
    expect(pageOf('Wrote "reports" in SQL for the whole of the college fest [college]', PAGES)).toBe(2);
  });

  it("does not guess", () => {
    expect(pageOf("Trained a model", PAGES)).toBeNull();
    expect(pageOf("Git", PAGES)).toBeNull();
    expect(pageOf("Built the order page", [])).toBeNull();
  });

  it("needs no search in a file of one page", () => expect(pageOf("Trained a model", ["scan"])).toBe(1));
});

describe("readPages", () => {
  it("reads each page of a PDF", async () => {
    const pages = await readPages(readFileSync("ai/evals/data/made/e4/resume-05-long.pdf"));
    expect(pages).toHaveLength(2);
    expect(pageOf("Careful worker who writes things down and asks early.", pages)).toBe(1);
  });

  it("gives nothing for a file it can't read, instead of failing", async () => {
    await expect(readPages(Buffer.from("%PDF-1.7 broken"))).resolves.toEqual([]);
  });
});
