import { findCutoffs, findMainReason, outcomeOf, type JobStanding, type MissingItem } from "@/lib/results/standing";
import { writeStudentNote } from "@/lib/services/studentDetailService";
import type { ChecklistItem } from "@/lib/schemas/checklist";
import type { ItemMark } from "@/lib/schemas/runResult";

const item = (id: string, core: boolean): ChecklistItem => ({ id, kind: "MUST", core, text: id, skills: [id], anyOf: false, acceptEquivalents: [], check: "NAMED_SKILL", jdQuote: null });
const mark = (itemId: string, letter: "b" | "d"): ItemMark => ({ itemId, mark: 0, chances: { a: 0, b: 0, c: 0, d: 0, e: 0, [letter]: 1 }, basis: "AI", clear: true, proofItemId: null });
const missing = (answer: MissingItem["answer"]): MissingItem => ({ itemId: "react", text: "React", level: "CORE", answer });
const job = (outcome: JobStanding["outcome"], more: Partial<JobStanding> = {}): JobStanding => ({ outcome, blockedBy: [], missing: [], shortlist: null, ...more });

it("calls Partial close only when one core requirement is short", () => {
  const items = [item("react", true), item("sql", true), item("docker", false)];
  const marks = (react: "b" | "d", sql: "b" | "d") => [mark("react", react), mark("sql", sql), mark("docker", "d")];
  expect(outcomeOf("PARTIAL", items, marks("b", "d"), 0.5)).toBe("CLOSE");
  expect(outcomeOf("PARTIAL", items, marks("d", "d"), 0.5)).toBe("TOO_LOW");
  expect(outcomeOf("FEW", items, marks("b", "d"), 0.5)).toBe("TOO_LOW");
  expect(outcomeOf("NOT_ELIGIBLE", items, [], 0.5)).toBe("BLOCKED");
});

describe("findMainReason", () => {
  const low = (answer: MissingItem["answer"]) => job("TOO_LOW", { missing: [missing(answer)] });

  it.each([
    ["PLACED", [job("GOOD", { shortlist: { stage: "ACCEPTED", stoppedBy: null } }), job("BLOCKED")], true],
    ["SHORTLISTED", [job("GOOD", { shortlist: { stage: null, stoppedBy: null } })], true],
    ["NO_RESUME", [job("BLOCKED")], false],
    ["NOT_MATCHED", [], true],
    ["BLOCKED_BY_RULES", [job("BLOCKED"), job("BLOCKED"), low("LISTED")], true],
    ["LISTED_WITHOUT_PROOF", [job("BLOCKED"), low("LISTED"), low("LISTED")], true],
    ["SKILLS_NOT_SHOWN", [low("NOT_SHOWN"), low("NOT_SHOWN"), low("LISTED")], true],
    ["NEEDS_LOOK", [job("NEEDS_LOOK")], true],
    ["GOOD_BUT_NOT_CHOSEN", [job("GOOD")], true],
  ] as const)("finds %s", (reason, jobs, hasResume) => {
    expect(findMainReason([...jobs], hasResume)).toBe(reason);
  });
});

it("counts everything that opens at each cutoff", () => {
  expect(findCutoffs([8, 7.5, 8])).toEqual([{ cgpa: 7.5, jobs: 1 }, { cgpa: 8, jobs: 3 }]);
  expect(findCutoffs([])).toEqual([]);
});

it("writes a note about the resume only when one proof would help", () => {
  expect(writeStudentNote([])).toBeNull();
  expect(writeStudentNote([{ label: "React", isListed: true, jobIds: ["j"] }])).toMatch(/lists "React".*If you have used it/);
});
