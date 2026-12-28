import {
  answerOf, bestMark, confidenceOf, countCore, questionFor, quoteFrom, unclearItems,
} from "@/lib/results/marks";
import type { ChecklistItem } from "@/lib/schemas/checklist";
import type { ItemMark, ProofEntry } from "@/lib/schemas/runResult";

const item = (id: string, fields: Partial<ChecklistItem> = {}): ChecklistItem => ({
  id, kind: "MUST", core: false, text: id, skills: [id], anyOf: false, acceptEquivalents: [], check: "NAMED_SKILL", jdQuote: null, ...fields,
});
const NONE = { a: 0, b: 0, c: 0, d: 0, e: 0 };
const mark = (itemId: string, chances: Partial<typeof NONE> | null, fields: Partial<ItemMark> = {}): ItemMark => ({
  itemId, mark: 0.5, chances: chances && { ...NONE, ...chances }, basis: "AI", clear: true, proofItemId: `${itemId}-proof`, ...fields,
});
const entry = (fields: Partial<ProofEntry> = {}): ProofEntry => ({
  _id: "p", type: "PROJECT", title: "Canteen", text: "Canteen\nBuilt the order page in React\nServed 400 students", skills: [], ...fields,
});

describe("answerOf", () => {
  it.each([
    [{ a: 0.7, b: 0.3 }, "RESULT", null],
    [{ a: 0.3, b: 0.5, e: 0.2 }, "USED", null],
    [{ c: 0.6, e: 0.4 }, "RELATED", null],
    [{ d: 1 }, "LISTED", null],
    [{ e: 0.9, d: 0.1 }, "NOT_SHOWN", null],
    [{ b: 0.5, e: 0.5 }, "UNCLEAR", "USED"],
    [{ c: 0.4, d: 0.3, e: 0.3 }, "UNCLEAR", "RELATED"],
  ])("reads %j as %s", (chances, answer, closest) => {
    expect(answerOf(mark("x", chances), 0.6)).toEqual({ answer, closest });
  });

  it("never turns an unchecked requirement into one that is not shown", () => {
    expect(answerOf(mark("x", null, { basis: "NOT_CHECKED", mark: 0 }), 0.6)).toEqual({ answer: "NOT_CHECKED", closest: null });
  });

  it("says listed when AI saw nothing but the name is in the text", () => {
    expect(answerOf(mark("x", { e: 1 }, { basis: "CODE_RAISED" }), 0.6).answer).toBe("LISTED");
  });
});

describe("countCore", () => {
  it("counts the core requirements that were used, and says which nobody checked", () => {
    const items = [item("a", { core: true }), item("b", { core: true }), item("c")];
    const marks = [mark("a", { b: 1 }), mark("b", null, { basis: "NOT_CHECKED" }), mark("c", { b: 1 })];
    expect(countCore(items, marks, 0.5)).toEqual({ used: 1, total: 2, unchecked: 1 });
  });

  it("treats every must-have as core when none is marked", () => {
    const items = [item("a"), item("b"), item("n", { kind: "NICE" })];
    expect(countCore(items, [mark("a", { a: 0.5 }), mark("b", { b: 0.4 }), mark("n", { b: 1 })], 0.5)).toEqual({ used: 1, total: 2, unchecked: 0 });
  });
});

it.each([[75, "HIGH"], [74.9, "MEDIUM"], [40, "MEDIUM"], [39, "LOW"], [null, null]])("calls a confidence of %s %s", (index, level) => {
  expect(confidenceOf(index, { high: 75, medium: 40 })).toBe(level);
});

it("asks about the unclear must-haves, core first", () => {
  const items = [item("docker"), item("react", { core: true }), item("sql"), item("go", { kind: "NICE" })];
  const marks = items.map(({ id }) => mark(id, { d: 1 }, { clear: id === "sql" }));
  expect(unclearItems(items, marks).map(({ id }) => id)).toEqual(["react", "docker"]);
  expect(questionFor(items[0])).toBe("Where have you used Docker?");
  expect(questionFor(item("x", { skills: ["react", "docker"], anyOf: true }))).toBe("Where have you used React or Docker?");
  expect(questionFor(item("x", { skills: [], text: "Writes clearly" }))).toContain('"Writes clearly"');
});

describe("quoteFrom", () => {
  const skills: ProofEntry["skills"] = [
    { name: "react", use: "LISTED", quote: "React, Git" },
    { name: "react", use: "USED", quote: "Built the order page in React" },
  ];

  it("takes the line where the skill was used before one that lists it", () => {
    expect(quoteFrom(item("react"), entry({ skills }))).toBe("Built the order page in React");
    expect(quoteFrom(item("vue", { acceptEquivalents: ["react"] }), entry({ skills }))).toBe("Built the order page in React");
  });

  it("falls back to the closest line, and not to the title", () => {
    expect(quoteFrom(item("t", { skills: [], text: "Work that served many students" }), entry())).toBe("Served 400 students");
    expect(quoteFrom(item("t", { skills: [], text: "zzz" }), entry())).toBe("Built the order page in React");
    expect(quoteFrom(item("t", { skills: [] }), entry({ text: "Canteen" }))).toBe("Canteen");
    expect(quoteFrom(item("t", { skills: [] }), entry({ text: "" }))).toBeNull();
  });

  it("cuts a very long line at a word", () => {
    const quote = quoteFrom(item("t", { skills: [] }), entry({ text: "word ".repeat(100) }))!;
    expect(quote.length).toBeLessThanOrEqual(241);
    expect(quote).toMatch(/word…$/);
  });
});

it("shows the quote that says most: strong proof of a core requirement", () => {
  const items = [item("core", { core: true }), item("must"), item("nice", { kind: "NICE" })];
  const best = (marks: ItemMark[]) => bestMark(items, marks)?.itemId;
  expect(best([mark("nice", {}, { mark: 1 }), mark("must", {}, { mark: 1 }), mark("core", {}, { mark: 1 })])).toBe("core");
  expect(best([mark("must", {}, { mark: 0.8 }), mark("core", {}, { mark: 0.35 })])).toBe("must");
  expect(best([mark("core", {}, { mark: 1, proofItemId: null })])).toBeUndefined();
  expect(best([mark("core", {}, { mark: 0 })])).toBeUndefined();
});
