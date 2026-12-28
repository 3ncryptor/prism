import { csvResponse, toCsv } from "@/lib/csv";

it("writes rows that Excel reads as UTF-8 and never runs", () => {
  expect(toCsv([["Name", "Note"], ["Asha, R", "=HYPERLINK(\"http://x\")"], ["Zoë", null]])).toBe(
    "\uFEFFName,Note\r\n\"Asha, R\",\"'=HYPERLINK(\"\"http://x\"\")\"\r\nZoë,\r\n",
  );
});

it("is a file to save that no cache keeps", () => {
  const { headers } = csvResponse("students", []);
  expect(headers.get("Content-Disposition")).toBe('attachment; filename="students.csv"');
  expect(headers.get("Cache-Control")).toBe("no-store");
});
