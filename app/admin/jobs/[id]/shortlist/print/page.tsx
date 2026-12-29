import type { Metadata } from "next";
import { loadJob } from "@/app/admin/jobs/[id]/_components/loadJob";
import { PrintButton } from "@/app/admin/jobs/[id]/shortlist/_components/PrintButton";
import { Crumb } from "@/components/layout/Crumb";
import { PageHeader } from "@/components/layout/PageHeader";
import { Table } from "@/components/ui/Table";
import { requireRole } from "@/lib/auth/guard";
import { SHORTLIST_HEADINGS, toCells, type ShortlistCells } from "@/lib/export/shortlistCsv";
import { campusDate } from "@/lib/format/campusTime";
import { getShortlist } from "@/lib/services/shortlistService";

/** Names and emails can be one very long word, and a student is never cut in two between pages. */
const SHEET =
  "mt-6 [&_:is(td,th)]:[overflow-wrap:break-word] [&_tbody_:is(th,td:nth-child(2))]:[overflow-wrap:anywhere] print:[&_tr]:break-inside-avoid";

export const metadata: Metadata = { title: "Print the shortlist" };

/** The shortlist on paper, with the columns of the CSV. The menu is left out when it prints. */
export default async function PrintShortlistPage({ params }: PageProps<"/admin/jobs/[id]/shortlist/print">) {
  await requireRole("ADMIN");
  const { job, company } = await loadJob((await params).id);
  const { rows } = await getShortlist(job.id);
  const columns = Object.keys(SHORTLIST_HEADINGS) as (keyof ShortlistCells)[];
  const [first, ...others] = columns;

  return (
    <>
      <PageHeader
        title={
          <Crumb href={`/admin/jobs/${job.id}/shortlist`} label={company.name}>
            {job.title}
          </Crumb>
        }
        summary={`Shortlist of ${rows.length}, ${campusDate(new Date())}`}
        actions={<PrintButton />}
      />
      <div className={SHEET}>
        <Table caption="Shortlist" stacks>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column} scope="col">
                  {SHORTLIST_HEADINGS[column]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const cells = toCells(row);
              return (
                <tr key={row.studentId}>
                  <th scope="row">{cells[first]}</th>
                  {others.map((column) => (
                    <td key={column}>{cells[column]}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </Table>
      </div>
    </>
  );
}
