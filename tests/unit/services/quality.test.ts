import { kindOfCall, median } from "@/lib/services/qualityService";

it("tells a reached limit, a silent model and a refused answer apart", () => {
  expect(["daily-limit", "timeout", "unexpected-ValueError", "bad-quote"].map(kindOfCall)).toEqual(["LIMIT", "NO_ANSWER", "NO_ANSWER", "REFUSED_ANSWER"]);
});

it("finds the middle run time", () => {
  expect([median([]), median([9]), median([30, 10, 20]), median([10, 40, 20, 30])]).toEqual([null, 9, 20, 25]);
});
