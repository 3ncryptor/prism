import { MAX_CORE } from "@/lib/config/checklistLimits";
import type { ChecklistItem, Rule, RuleType } from "@/lib/schemas/checklist";

/** What an officer edits. */
export interface Content {
  items: ChecklistItem[];
  rules: Rule[];
}

/** One choice on the screen. In the data, core is a must-have with a flag. */
export type Level = "CORE" | "MUST" | "NICE";
export const LEVELS: readonly Level[] = ["CORE", "MUST", "NICE"];

const RULE_ORDER: readonly RuleType[] = ["BATCH", "MIN_CGPA", "BRANCH", "MIN_EXPERIENCE_MONTHS"];

export const levelOf = ({ kind, core }: ChecklistItem): Level => (core ? "CORE" : kind);
export const itemsAt = (items: ChecklistItem[], level: Level): ChecklistItem[] => items.filter((item) => levelOf(item) === level);
export const isCoreFull = (items: ChecklistItem[]): boolean => itemsAt(items, "CORE").length >= MAX_CORE;

export function newItem(id: string): ChecklistItem {
  return { id, kind: "MUST", core: false, text: "", skills: [], anyOf: false, acceptEquivalents: [], check: "NEEDS_READING", jdQuote: null };
}

/** The item goes to the end of its new group. */
export function setLevel(items: ChecklistItem[], id: string, level: Level): ChecklistItem[] {
  const item = items.find((one) => one.id === id);
  if (!item) return items;
  const moved: ChecklistItem = { ...item, kind: level === "NICE" ? "NICE" : "MUST", core: level === "CORE" };
  return [...items.filter((one) => one.id !== id), moved];
}

/** Swaps the item with its neighbour in the same group. At the end of the group nothing changes. */
export function moveItem(items: ChecklistItem[], id: string, step: -1 | 1): ChecklistItem[] {
  const item = items.find((one) => one.id === id);
  if (!item) return items;
  const group = itemsAt(items, levelOf(item));
  const neighbour = group[group.indexOf(item) + step];
  if (!neighbour) return items;
  return items.map((one) => (one === item ? neighbour : one === neighbour ? item : one));
}

/** Changes an item, and drops choices that no longer fit its skills, so that it can always be saved. */
export function changeItem(items: ChecklistItem[], id: string, change: Partial<ChecklistItem>): ChecklistItem[] {
  return items.map((item) => (item.id === id ? tidy({ ...item, ...change }) : item));
}

function tidy(item: ChecklistItem): ChecklistItem {
  const count = item.skills.length;
  const anyOf = item.anyOf && count > 1;
  return {
    ...item,
    anyOf,
    acceptEquivalents: canAcceptOthers({ ...item, anyOf }) ? item.acceptEquivalents : [],
    check: count === 0 ? "NEEDS_READING" : item.check,
  };
}

/** "Also accept" is only clear for one skill, or when any one of several is enough. */
export const canAcceptOthers = ({ skills, anyOf }: ChecklistItem): boolean => skills.length === 1 || (skills.length > 1 && anyOf);

export const findRule = <T extends RuleType>(rules: Rule[], type: T) =>
  rules.find((rule): rule is Extract<Rule, { type: T }> => rule.type === type);

export const withoutRule = (rules: Rule[], type: RuleType): Rule[] => rules.filter((rule) => rule.type !== type);

export function withRule(rules: Rule[], rule: Rule): Rule[] {
  return [...withoutRule(rules, rule.type), rule].toSorted((a, b) => RULE_ORDER.indexOf(a.type) - RULE_ORDER.indexOf(b.type));
}

/** Why this can't be saved yet, in words for the officer. */
export function problemWith({ items }: Content): string | null {
  return items.some(({ text }) => text.trim() === "") ? "One requirement has no text yet." : null;
}

export interface Difference {
  /** In both, but not the same. */
  changed: string[];
  onlyMine: string[];
  onlyTheirs: string[];
}

/** What two versions of the same checklist do not share, by the text of each requirement. */
export function compareItems(mine: ChecklistItem[], theirs: ChecklistItem[]): Difference {
  const mineById = new Map(mine.map((item) => [item.id, item]));
  const theirIds = new Set(theirs.map(({ id }) => id));
  const keyOf = (item: ChecklistItem) => JSON.stringify(Object.entries(item).toSorted(([a], [b]) => a.localeCompare(b)));
  const textOf = ({ text }: ChecklistItem) => text;
  return {
    changed: theirs.filter((item) => mineById.has(item.id) && keyOf(mineById.get(item.id)!) !== keyOf(item)).map(textOf),
    onlyMine: mine.filter(({ id }) => !theirIds.has(id)).map(textOf),
    onlyTheirs: theirs.filter(({ id }) => !mineById.has(id)).map(textOf),
  };
}
