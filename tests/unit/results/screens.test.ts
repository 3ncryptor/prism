import { compareRows } from "@/app/admin/jobs/[id]/results/_components/compareRows";
import { progressWords } from "@/app/admin/jobs/[id]/results/_components/runWords";
import { campusTime } from "@/lib/format/campusTime";
import { markWords } from "@/lib/results/words";
import type { MarkView, ResultDetail } from "@/lib/services/resultService";

const NOW = new Date("2026-12-29T08:00:00Z");

it("writes times for the college, wherever the server runs", () => {
  expect(campusTime(new Date("2026-12-29T10:10:00Z"), NOW)).toBe("3:40 pm");
  // 19:00 in London is already the next day in India.
  expect(campusTime(new Date("2026-12-29T19:00:00Z"), NOW)).toBe("12:30 am on 30 December");
});

it("says how far a run is", () => {
  expect(progressWords({ stage: "RANKING" })).toBe("Putting students in order.");
});

it("words each mark so that unsure never reads as no", () => {
  const words = (answer: MarkView["answer"], closest: MarkView["closest"] = null, basis: MarkView["basis"] = "AI") => markWords({ answer, closest, basis });
  expect(words("RESULT")).toBe("Used, with a result");
  expect(words("UNCLEAR", "USED")).toBe("Unclear, perhaps used");
  expect(words("UNCLEAR", "USED", "CODE_ONLY")).toBe("Partly shown");
  expect(words("NOT_CHECKED", null, "NOT_CHECKED")).toBe("Not checked");
});

it("puts the rows where students differ first, whatever their quotes say", () => {
  const mark = (itemId: string, answer: MarkView["answer"], quote: string) =>
    ({ itemId, text: itemId, level: "MUST", basis: "AI", answer, closest: null, proof: { quote, entry: "", type: "OTHER", page: 1 } }) satisfies MarkView;
  const result = (marks: MarkView[]) => ({ group: "STRONG", confidence: "HIGH", resume: null, marks }) as unknown as ResultDetail;
  const rows = compareRows([result([mark("React", "USED", "a"), mark("SQL", "USED", "x")]), result([mark("React", "USED", "b"), mark("SQL", "LISTED", "y")])]);
  expect(rows.map(({ name, isSame }) => [name, isSame])).toEqual([["SQL", false], ["Group", true], ["Confidence", true], ["React", true], ["Resume used", true]]);
  expect(rows[0].cells).toEqual([{ text: "Used", quote: "x" }, { text: "Only listed", quote: "y" }]);
});
