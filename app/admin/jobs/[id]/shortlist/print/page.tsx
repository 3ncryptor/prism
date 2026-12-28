import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PrintButton } from "@/app/admin/jobs/[id]/shortlist/_components/PrintButton";
import { Crumb } from "@/components/layout/Crumb";
import { PageHeader } from "@/components/layout/PageHeader";
import { Table } from "@/components/ui/Table";
import { requireRole } from "@/lib/auth/guard";
import { SHORTLIST_HEADINGS, toCells, type ShortlistCells } from "@/lib/export/shortlistCsv";
import { campusDate } from "@/lib/format/campusTime";
import { getJob, JobNotFoundError } from "@/lib/services/jobService";
import { getShortlist } from "@/lib/services/shortlistService";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "Print the shortlist" };

async function load(id: string) {
  try {
    return await getJob(id);
  } catch (error) {
    if (error instanceof JobNotFoundError) notFound();
    throw error;
  }
}

/** The shortlist on paper, with the columns of the CSV. The menu is left out when it prints. */
export default async function PrintShortlistPage({ params }: PageProps<"/admin/jobs/[id]/shortlist/print">) {
  await requireRole("ADMIN");
  const { job, company } = await load((await params).id);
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
      <div className={styles.sheet}>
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
