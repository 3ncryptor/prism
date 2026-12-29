import { headline, placementWords, reasonWords, shortOf } from "@/app/admin/students/[id]/_components/studentWords";
import type { StudentDetail } from "@/lib/services/studentDetailService";

const summary: StudentDetail["summary"] = {
  jobs: 3, shortlisted: 0, blocked: { total: 2, byRule: [{ rule: "MIN_CGPA", jobs: 2 }] }, tooLow: 1, close: 0, needsLook: 0, good: 0,
};
const missing = (text: string, answer: "LISTED" | "NOT_SHOWN", level: "CORE" | "NICE" = "CORE") => ({ itemId: text, text, answer, level });

test("a placed student's headline names the job", () => {
  const placement = { company: "Acme", role: "Intern", lakhs: 8.5, placedOn: new Date("2027-01-05T06:00:00Z"), isByHand: true };
  expect(headline({ mainReason: "PLACED", summary, placement })).toBe("Placed at Acme as Intern");
  expect(headline({ mainReason: "PLACED", summary, placement: null })).toBe("Placed");
  expect(placementWords(placement)).toMatch(/^Since .*2027, 8.5 lakh a year. Recorded by hand.$/);
});

test("counts the jobs, and says which rule stopped the most", () => {
  expect(headline({ mainReason: "BLOCKED_BY_RULES", summary, placement: null })).toBe("On no shortlist in 3 jobs");
  expect(reasonWords({ mainReason: "BLOCKED_BY_RULES", summary })).toBe("Mostly stopped by a rule: CGPA in 2.");
  expect(reasonWords({ mainReason: "SHORTLISTED", summary })).toBeNull();
});

test("names the first important requirement that is missing", () => {
  const found = { outcome: "TOO_LOW", failed: [], missing: [missing("React", "LISTED"), missing("SQL", "NOT_SHOWN"), missing("Docker", "NOT_SHOWN", "NICE")] } as const;
  expect(shortOf({ ...found, failed: [], missing: [...found.missing] })).toBe("React (only listed), and 1 more");
  expect(shortOf({ outcome: "GOOD", failed: [], missing: [missing("Docker", "NOT_SHOWN", "NICE")] })).toBe("Nothing important");
});
