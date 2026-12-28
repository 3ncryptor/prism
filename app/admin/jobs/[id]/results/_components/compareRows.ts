import { LEVEL_NAMES } from "@/app/admin/jobs/[id]/results/_components/MarkList";
import type { CompareRow } from "@/components/shared/CompareTable";
import { CONFIDENCE_NAMES, GROUP_NAMES, markWords } from "@/lib/results/words";
import type { ResultDetail } from "@/lib/services/resultService";

/** One row for each fact and requirement. Rows where the students differ come first. */
export function compareRows(results: ResultDetail[]): CompareRow[] {
  const row = (name: string, level: string | null, cells: CompareRow["cells"]): CompareRow => ({
    name,
    level,
    cells,
    // Quotes always differ. The answer is what counts.
    isSame: cells.every(({ text }) => text === cells[0].text),
  });
  const fact = (name: string, read: (result: ResultDetail) => string) =>
    row(name, null, results.map((result) => ({ text: read(result), quote: null })));

  const requirements = results[0].marks.map(({ itemId, text, level }) =>
    row(text, LEVEL_NAMES[level], results.map(({ marks }) => {
      const mark = marks.find((one) => one.itemId === itemId);
      return mark ? { text: markWords(mark), quote: mark.proof?.quote ?? null } : { text: "Not marked", quote: null };
    })),
  );
  const rows = [
    fact("Group", ({ group }) => GROUP_NAMES[group]),
    fact("Confidence", ({ confidence }) => (confidence ? CONFIDENCE_NAMES[confidence] : "Not known")),
    ...requirements,
    fact("Resume used", ({ resume }) => resume?.role ?? "None"),
  ];
  return [...rows.filter(({ isSame }) => !isSame), ...rows.filter(({ isSame }) => isSame)];
}
