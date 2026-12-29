import { campusMonthStart } from "@/lib/format/campusTime";
import { findKpis, reachedAt, type CountedEntry, type KpiFacts } from "@/lib/today/kpis";

const NOW = new Date("2027-01-20T10:00:00Z");
const MONTH = campusMonthStart(NOW);
const day = (text: string) => new Date(`${text}T06:00:00Z`);
const entry = (studentId: string, stage: CountedEntry["stage"], stageDates: CountedEntry["stageDates"], createdAt = day("2026-12-01"), jobId = "job"): CountedEntry => ({
  studentId, jobId, stage, stageDates, createdAt, updatedAt: createdAt, stoppedBy: null,
});
const EMPTY: KpiFacts = { available: [], entries: [], placedByHand: [], jobs: [], everEligible: new Set() };
const students = (...ids: string[]) => ids.map((id) => ({ id, createdAt: day("2026-11-01") }));

it("starts a month at midnight at the college", () => {
  expect(MONTH.toISOString()).toBe("2026-12-31T18:30:00.000Z");
  expect(campusMonthStart(new Date("2026-12-31T19:00:00Z"))).toEqual(MONTH);
});

it("has no number where there is nothing to measure", () => {
  expect(findKpis({ ...EMPTY, available: students("a") }, NOW, MONTH)).toEqual({
    placed: { value: 0, of: 1, previous: 0 }, neverShortlisted: null, daysToShortlist: null, offersPer10Sent: null,
  });
});

it("compares each number with the start of the month", () => {
  const facts: KpiFacts = {
    available: students("asha", "bela", "chad", "dev"),
    entries: [
      entry("asha", "ACCEPTED", { SENT: day("2026-12-02"), OFFER: day("2026-12-10"), ACCEPTED: day("2026-12-12") }),
      entry("bela", "OFFER", { SENT: day("2026-12-02"), OFFER: day("2027-01-05") }),
      entry("chad", null, {}, day("2027-01-03")),
      entry("dev", "SENT", { SENT: day("2027-01-03") }, day("2027-01-03"), "later"),
      // Placed and no longer looking. This student still counts.
      entry("gone", "ACCEPTED", { ACCEPTED: day("2026-12-12") }),
    ],
    placedByHand: [
      { studentId: "asha", placedOn: day("2026-12-20") },
      { studentId: "elsewhere", placedOn: day("2027-01-10") },
    ],
    jobs: [
      { id: "job", createdAt: day("2026-11-28") },
      { id: "later", createdAt: day("2027-01-01") },
      { id: "not sent", createdAt: day("2027-01-01") },
    ],
    everEligible: new Set(["asha"]),
  };
  expect(findKpis(facts, NOW, MONTH)).toEqual({
    placed: { value: 3, of: 6, previous: 2 },
    neverShortlisted: { value: 0, eligible: 0, previous: 2 },
    daysToShortlist: { value: 3, previous: 4 },
    offersPer10Sent: { value: 7.5, previous: 6.7 },
  });
});

it("dates a skipped stage by the next one", () => {
  const accepted = entry("a", "ACCEPTED", { ACCEPTED: day("2026-12-12") });
  expect(reachedAt(accepted, "OFFER")).toEqual(day("2026-12-12"));
  expect(reachedAt(entry("a", "SENT", {}), "OFFER")).toBeNull();
  expect(reachedAt(entry("a", "SENT", {}), "SENT")).toEqual(day("2026-12-01"));
});
