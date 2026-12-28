import {
  canAcceptOthers, changeItem, compareItems, isCoreFull, itemsAt, levelOf, moveItem, newItem, problemWith, setLevel, withRule,
} from "@/app/admin/jobs/[id]/checklist/_components/checklistEdits";
import type { ChecklistItem, Rule } from "@/lib/schemas/checklist";

const item = (id: string, change: Partial<ChecklistItem> = {}): ChecklistItem => ({ ...newItem(id), text: id, ...change });
const ids = (items: ChecklistItem[]) => items.map(({ id }) => id).join("");
const nice = { kind: "NICE" } as const;
const core = { core: true };

describe("moveItem", () => {
  const items = [item("a"), item("x", nice), item("b"), item("c")];

  it("swaps with the neighbour in the same group, past items of other groups", () => {
    expect(ids(moveItem(items, "a", 1))).toBe("bxac");
    expect(ids(moveItem(items, "c", -1))).toBe("axcb");
  });

  it("changes nothing at the end of the group, or for an unknown item", () => {
    expect(moveItem(items, "a", -1)).toBe(items);
    expect(moveItem(items, "x", 1)).toBe(items);
    expect(moveItem(items, "?", 1)).toBe(items);
  });
});

describe("setLevel", () => {
  it("puts the item last in its new group, and never leaves a core nice-to-have", () => {
    const items = setLevel([item("a", core), item("b", nice)], "a", "NICE");
    expect(itemsAt(items, "NICE").map(({ id }) => id)).toEqual(["b", "a"]);
    expect(items.map(levelOf)).toEqual(["NICE", "NICE"]);
    expect(setLevel(items, "a", "CORE").at(-1)).toMatchObject({ id: "a", kind: "MUST", core: true });
  });

  it("knows when three are core", () => {
    expect(isCoreFull([item("a", core), item("b", core)])).toBe(false);
    expect(isCoreFull([item("a", core), item("b", core), item("c", core)])).toBe(true);
  });
});

describe("changeItem drops choices that no longer fit", () => {
  const full = item("a", { skills: ["docker", "podman"], anyOf: true, acceptEquivalents: ["kubernetes"], check: "NAMED_SKILL" });
  const change = (values: Partial<ChecklistItem>) => changeItem([full], "a", values)[0];

  it.each<[Partial<ChecklistItem>, Partial<ChecklistItem>]>([
    [{ skills: ["docker"] }, { anyOf: false, acceptEquivalents: ["kubernetes"], check: "NAMED_SKILL" }],
    [{ anyOf: false }, { acceptEquivalents: [], check: "NAMED_SKILL" }],
    [{ skills: [] }, { anyOf: false, acceptEquivalents: [], check: "NEEDS_READING" }],
    [{ text: "x" }, { anyOf: true, acceptEquivalents: ["kubernetes"] }],
  ])("after %j", (values, expected) => {
    expect(change(values)).toMatchObject(expected);
  });

  it("offers others only for one skill, or any one of several", () => {
    expect([full, { ...full, anyOf: false }, { ...full, skills: ["docker"] }, { ...full, skills: [] }].map(canAcceptOthers)).toEqual([
      true, false, true, false,
    ]);
  });
});

it("keeps the rules in one order, one of each kind", () => {
  const cgpa = (value: number): Rule => ({ type: "MIN_CGPA", value, blocking: true });
  const batch: Rule = { type: "BATCH", anyOf: [2028], blocking: true };
  expect(withRule(withRule([cgpa(8)], batch), cgpa(7))).toEqual([batch, cgpa(7)]);
});

it("does not save an item without text", () => {
  expect(problemWith({ items: [item("a", { text: " " })], rules: [] })).toMatch(/no text/);
  expect(problemWith({ items: [item("a")], rules: [] })).toBeNull();
});

it("names what two versions do not share, whatever the order of fields", () => {
  const same = item("a");
  const reordered = Object.fromEntries(Object.entries(same).reverse()) as ChecklistItem;
  expect(compareItems([same, item("b"), item("d")], [reordered, item("b", { text: "B2" }), item("c")])).toEqual({
    changed: ["B2"],
    onlyMine: ["d"],
    onlyTheirs: ["c"],
  });
});
