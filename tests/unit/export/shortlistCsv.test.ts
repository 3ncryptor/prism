import { toShortlistCsv } from "@/lib/export/shortlistCsv";
import { toFileName } from "@/lib/services/exportService";
import type { ShortlistRow } from "@/lib/services/shortlistService";

const row = (fields: Partial<ShortlistRow> = {}): ShortlistRow => ({
  studentId: "s", name: "Asha Verma", email: "asha@college.example", group: "STRONG", core: { used: 2, total: 2, unchecked: 0 },
  confidence: "HIGH", note: "", overrideReason: null, warning: null, stage: null, stoppedBy: null, stageDates: {}, lakhs: null, ...fields,
});

it("has a heading and one line per student, in the words of the screen", () => {
  expect(toShortlistCsv([row(), row({ name: "Ravi", group: "PARTIAL", note: "Call first, then mail", overrideReason: "Strong SQL" })])).toBe(
    "\uFEFFStudent,Email,Group,Core,Confidence,Note,Why added\r\n" +
      "Asha Verma,asha@college.example,Strong,2 of 2,High,,\r\n" +
      'Ravi,asha@college.example,Partial,2 of 2,High,"Call first, then mail",Strong SQL\r\n',
  );
});

it("exports text that a spreadsheet would run as text (ST11)", () => {
  const csv = toShortlistCsv([row({ name: "=1+1", email: "+x@college.example", note: "-2", overrideReason: "@SUM(A1)" })]);
  expect(csv).toContain("'=1+1,'+x@college.example,Strong,2 of 2,High,'-2,'@SUM(A1)");
});

it("names the file after the company and job, with plain letters only", () => {
  expect(toFileName('Café "Noir" / SDE\r\nIntern')).toBe("cafe-noir-sde-intern");
  expect(toFileName("नमस्ते")).toBe("job");
});
