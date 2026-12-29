import { NO_GOALS } from "@/lib/schemas/goals";
import { progressTo } from "@/lib/today/goals";
import type { TodayKpis } from "@/lib/today/kpis";

const kpis: TodayKpis = {
  placed: { value: 30, of: 100, previous: 20 },
  neverShortlisted: { value: 40, eligible: 10, previous: null },
  daysToShortlist: null,
  offersPer10Sent: { value: 5, previous: null },
};

test("more is better for placed, as a share, and for offers", () => {
  expect(progressTo(kpis, { ...NO_GOALS, placed: 60 }, "placed")).toEqual({ goal: 60, isMet: false, part: 0.5 });
  expect(progressTo(kpis, { ...NO_GOALS, offersPer10Sent: 4 }, "offersPer10Sent")).toEqual({ goal: 4, isMet: true, part: 1 });
});

test("less is better for students never shortlisted", () => {
  expect(progressTo(kpis, { ...NO_GOALS, neverShortlisted: 20 }, "neverShortlisted")).toEqual({ goal: 20, isMet: false, part: 0.5 });
  expect(progressTo(kpis, { ...NO_GOALS, neverShortlisted: 40 }, "neverShortlisted")).toMatchObject({ isMet: true, part: 1 });
});

test("no goal, or nothing to measure, has no progress", () => {
  expect(progressTo(kpis, NO_GOALS, "placed")).toBeNull();
  expect(progressTo(kpis, { ...NO_GOALS, daysToShortlist: 2 }, "daysToShortlist")).toBeNull();
});
