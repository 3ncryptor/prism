import type { ChecklistItem } from "@/lib/schemas/checklist";
import type { ItemMark, ProofEntry, RunResult, ViewSettings } from "@/lib/schemas/runResult";
import type { Confidence, CoreCount } from "@/lib/results/words";
import { skillLabel } from "@/lib/skills";

/** Turns saved marks into what an officer reads. Nothing here changes a mark or a group. */

export type Answer = "RESULT" | "USED" | "RELATED" | "LISTED" | "NOT_SHOWN";
export interface MarkAnswer {
  answer: Answer | "UNCLEAR" | "NOT_CHECKED";
  /** For UNCLEAR: the likeliest answer, although it is not likely enough. */
  closest: Answer | null;
}

export type Level = "CORE" | "MUST" | "NICE";
export const levelOf = ({ core, kind }: Pick<ChecklistItem, "core" | "kind">): Level => (core ? "CORE" : kind);

export function answerOf({ chances, basis }: ItemMark, unclearBelow: number): MarkAnswer {
  if (basis === "NOT_CHECKED" || !chances) return { answer: "NOT_CHECKED", closest: null };
  // AI saw nothing, but the name is in the resume. Code can't prove more than that.
  if (basis === "CODE_RAISED") return { answer: "LISTED", closest: null };
  const { a, b, c, d, e } = chances;
  const answers: [Answer, number][] = [
    // Both mean "used", so together they decide whether that is certain.
    [a > b ? "RESULT" : "USED", a + b],
    ["RELATED", c],
    ["LISTED", d],
    ["NOT_SHOWN", e],
  ];
  const [answer, chance] = answers.reduce((best, next) => (next[1] > best[1] ? next : best));
  return chance >= unclearBelow ? { answer, closest: null } : { answer: "UNCLEAR", closest: answer };
}

/** If no requirement is marked core, every must-have counts as core, as in ai/prism/engine/groups.py. */
export function coreItems<T extends Pick<ChecklistItem, "kind" | "core">>(items: T[]): T[] {
  const must = items.filter(({ kind }) => kind === "MUST");
  const core = must.filter((item) => item.core);
  return core.length > 0 ? core : must;
}

export function countCore(items: ChecklistItem[], marks: ItemMark[], usedFrom: number): CoreCount {
  const markOf = new Map(marks.map((mark) => [mark.itemId, mark]));
  const core = coreItems(items).map(({ id }) => markOf.get(id));
  return {
    used: core.filter((mark) => mark?.chances && mark.chances.a + mark.chances.b >= usedFrom).length,
    total: core.length,
    unchecked: core.filter((mark) => !mark || mark.basis === "NOT_CHECKED").length,
  };
}

export function confidenceOf(index: number | null, { high, medium }: ViewSettings["confidence"]): Confidence | null {
  if (index === null) return null;
  if (index >= high) return "HIGH";
  return index >= medium ? "MEDIUM" : "LOW";
}

/** The must-haves behind a confidence below 100%, core first. */
export function unclearItems(items: ChecklistItem[], marks: ItemMark[]): ChecklistItem[] {
  const clear = new Set(marks.filter((mark) => mark.clear).map(({ itemId }) => itemId));
  return items.filter(({ id, kind }) => kind === "MUST" && !clear.has(id)).sort((a, b) => Number(b.core) - Number(a.core));
}

/** What to ask the student about something the resume leaves open. */
export function questionFor({ skills, anyOf, text }: ChecklistItem): string {
  if (skills.length === 0) return `Which of your work shows this best: "${text}"?`;
  const names = new Intl.ListFormat("en-GB", { type: anyOf ? "disjunction" : "conjunction" }).format(skills.map(skillLabel));
  return `Where have you used ${names}?`;
}

const MAX_QUOTE = 240;
const shorten = (text: string) => (text.length > MAX_QUOTE ? `${text.slice(0, MAX_QUOTE).replace(/\s+\S*$/, "")}…` : text);
const wordsOf = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}+#.]{3,}/gu) ?? []);
const USE_ORDER = { USED: 0, LISTED: 1, LEARNING: 2 } as const;

/** The line of the entry that shows the requirement. Its skills know their lines. Otherwise it is the closest line. */
export function quoteFrom(item: Pick<ChecklistItem, "text" | "skills" | "acceptEquivalents">, entry: ProofEntry): string | null {
  const asked = new Set([...item.skills, ...item.acceptEquivalents]);
  const [named] = entry.skills.filter(({ name, quote }) => asked.has(name) && quote).sort((a, b) => USE_ORDER[a.use] - USE_ORDER[b.use]);
  if (named) return shorten(named.quote);

  const wanted = wordsOf(item.text);
  const lines = entry.text.split("\n").map((line) => line.trim()).filter(Boolean);
  // The first line is the entry's title, which the screen shows beside the quote.
  const candidates = lines.length > 1 && lines[0] === entry.title ? lines.slice(1) : lines;
  const sharedWith = (line: string) => [...wordsOf(line)].filter((word) => wanted.has(word)).length;
  const best = candidates.reduce<string | null>((top, line) => (top === null || sharedWith(line) > sharedWith(top) ? line : top), null);
  return best && shorten(best);
}

/** The mark whose quote says most about a student: core first, then the strongest. */
export function bestMark(items: ChecklistItem[], marks: ItemMark[]): ItemMark | null {
  const itemOf = new Map(items.map((item) => [item.id, item]));
  const weight = { CORE: 2, MUST: 1, NICE: 0 };
  const rank = (mark: ItemMark) => {
    const item = itemOf.get(mark.itemId);
    // Something used for a must-have says more than something listed for a core one.
    return mark.mark + (item ? weight[levelOf(item)] / 10 : 0);
  };
  const proven = marks.filter(({ proofItemId, mark, itemId }) => proofItemId && mark > 0 && itemOf.has(itemId));
  return proven.reduce<ItemMark | null>((best, mark) => (best && rank(best) >= rank(mark) ? best : mark), null);
}

/** AI has not read the resume the marks come from, although this run uses AI. */
export function isWaitingForAi({ resumes, resumeId }: Pick<RunResult, "resumes" | "resumeId">): boolean {
  return resumes.some(({ resume, state }) => resume.resumeId === resumeId && state === "WAITING");
}
