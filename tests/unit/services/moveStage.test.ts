import { outcomeInputSchema } from "@/lib/schemas/shortlist";
import { moveStage } from "@/lib/services/moveStage";
import { isBehind } from "@/lib/services/outcomeService";

const day = (n: number) => new Date(Date.UTC(2026, 8, n));
const fresh = { stage: null, stoppedBy: null, stageDates: {} };
const interviewed = { stage: "INTERVIEWED" as const, stoppedBy: null, stageDates: { SENT: day(1), INTERVIEWED: day(5) } };
const now = { date: day(9), isDateGiven: false, isCorrection: false };

describe("moveStage", () => {
  it("moves forward and keeps the earlier days", () => {
    expect(moveStage(fresh, { ...now, stage: "SENT" })).toEqual({ stage: "SENT", stoppedBy: null, stageDates: { SENT: day(9) } });
    expect(moveStage(interviewed, { ...now, stage: "ACCEPTED" })).toEqual({
      stage: "ACCEPTED", stoppedBy: null, stageDates: { SENT: day(1), INTERVIEWED: day(5), ACCEPTED: day(9) },
    });
  });

  it("keeps the first day when the same stage is recorded again, unless a day is given", () => {
    expect(moveStage(interviewed, { ...now, stage: "INTERVIEWED" })).toEqual(interviewed);
    expect(moveStage(interviewed, { ...now, isDateGiven: true, stage: "INTERVIEWED" })).toMatchObject({ stageDates: { INTERVIEWED: day(9) } });
  });

  it("goes back only for a correction, which also drops the later days", () => {
    expect(moveStage(interviewed, { ...now, stage: "SENT" })).toBe("FURTHER");
    expect(moveStage(interviewed, { ...now, isCorrection: true, stage: "SENT" })).toEqual({ stage: "SENT", stoppedBy: null, stageDates: { SENT: day(1) } });
    expect(moveStage(interviewed, { ...now, isCorrection: true, stage: null })).toEqual(fresh);
  });

  it("records, changes and removes a reason, and drops it when the student goes on", () => {
    const stopped = moveStage(interviewed, { ...now, reason: "COMMUNICATION" });
    expect(stopped).toEqual({ ...interviewed, stoppedBy: "COMMUNICATION" });
    if (typeof stopped === "string") throw new Error(stopped);
    expect(moveStage(stopped, { ...now, reason: null })).toEqual(interviewed);
    expect(moveStage(stopped, { ...now, stage: "INTERVIEWED" })).toMatchObject({ stoppedBy: "COMMUNICATION" });
    expect(moveStage(stopped, { ...now, stage: "OFFER" })).toMatchObject({ stoppedBy: null });
  });

  it("has no reason for someone who was not sent, or who accepted", () => {
    expect(moveStage(fresh, { ...now, reason: "TEST" })).toBe("NOT_SENT");
    expect(moveStage({ ...interviewed, stage: "ACCEPTED" }, { ...now, reason: "TEST" })).toBe("ACCEPTED");
  });
});

it("says who was most likely not chosen", () => {
  const offer = 2;
  expect(isBehind({ stage: "SENT", stoppedBy: null }, offer)).toBe(true);
  expect(isBehind({ stage: "SENT", stoppedBy: null }, 0)).toBe(false);
  expect(isBehind({ stage: "SENT", stoppedBy: "TEST" }, offer)).toBe(false);
  expect(isBehind({ stage: "OFFER", stoppedBy: null }, 3)).toBe(false);
  expect(isBehind({ stage: null, stoppedBy: null }, offer)).toBe(false);
});

it.each([
  [{}], [{ pasted: "Asha" }], [{ stage: "SENT" }], [{ pasted: "Asha", studentIds: ["a"], stage: "SENT" }], [{ pasted: " ", stage: "SENT" }],
  [{ pasted: "Asha", stage: null }], [{ pasted: "Asha", stage: "HIRED" }], [{ pasted: "Asha", reason: "LAZY" }],
  [{ pasted: "Asha", stage: "ACCEPTED", reason: "TEST" }], [{ pasted: "Asha", stage: "SENT", on: "2026-02-30" }],
])("refuses %j", (input) => expect(outcomeInputSchema.safeParse(input).success).toBe(false));
