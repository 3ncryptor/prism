import { draftStateOf, isWorking } from "@/lib/services/draftStage";

const draft = { status: "DRAFT", version: 1, isEdited: false, draftedBy: "NOBODY" } as const;
const queued = { state: "RUNNING", stage: null, error: null } as const;
const failed = (code: string) => ({ state: "FAILED", stage: null, error: { code, message: "Why" } }) as const;

describe("draftStateOf", () => {
  it.each([
    [null, "READING"],
    ["SCANNING", "READING"],
    ["SORTING", "READING"],
    ["DRAFTING", "DRAFTING"],
    ["CHECKING", "CHECKING"],
  ])("shows the runner's stage %s as %s", (stage, expected) => {
    const state = draftStateOf(draft, { ...queued, stage });
    expect(state).toEqual({ stage: expected, error: null });
    expect(isWorking(state.stage)).toBe(true);
  });

  it("offers another try only when it can help", () => {
    expect(draftStateOf(draft, failed("BROKEN"))).toEqual({ stage: "FAILED", error: { message: "Why", canRetry: false } });
    expect(draftStateOf(draft, failed("STOPPED")).error?.canRetry).toBe(true);
    // A scan could not be read because AI was busy or off. It may work later.
    expect(draftStateOf(draft, failed("NO_TEXT")).error?.canRetry).toBe(true);
  });

  it("follows the officer once they have written in it, whatever the queue says", () => {
    expect(draftStateOf({ ...draft, isEdited: true }, failed("BROKEN")).stage).toBe("DRAFT");
    expect(draftStateOf({ ...draft, version: 2 }, failed("BROKEN")).stage).toBe("DRAFT");
    expect(draftStateOf({ ...draft, status: "APPROVED" }, queued).stage).toBe("APPROVED");
    expect(isWorking("DRAFT")).toBe(false);
  });

  it("reads a missing queue job as lost, unless the draft is written", () => {
    expect(draftStateOf(draft, null).stage).toBe("READING");
    expect(draftStateOf({ ...draft, draftedBy: "AI" }, null).stage).toBe("DRAFT");
  });
});
