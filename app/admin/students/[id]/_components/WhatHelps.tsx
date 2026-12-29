import { CopyButton } from "@/components/ui/CopyButton";
import { Table } from "@/components/ui/Table";
import type { StudentDetail } from "@/lib/services/studentDetailService";

/** Changes that alone would have opened a job. A CGPA is shown to the team only, since the student can't change it. */
export function WhatHelps({ help: { proofs, cutoffs }, note }: Pick<StudentDetail, "help" | "note">) {
  if (proofs === null) {
    return <p className="mt-2 text-soft">This could not be worked out right now. Open the page again in a minute.</p>;
  }
  if (proofs.length === 0 && cutoffs.length === 0) {
    return <p className="mt-2 text-soft">No single change would have opened one of these jobs.</p>;
  }
  return (
    <>
      <Table caption="What would help" stacks>
        <thead>
          <tr>
            <th scope="col">Change</th>
            <th scope="col" data-number>
              Jobs it would open
            </th>
            <th scope="col">Today</th>
          </tr>
        </thead>
        <tbody>
          {proofs.map(({ label, isListed, jobIds }) => (
            <tr key={label}>
              <th scope="row">Show work that uses {label}</th>
              <td data-number data-label="Jobs it would open">
                {jobIds.length}
              </td>
              <td className="text-soft">{isListed ? "Listed, but in no project or internship" : "Not on the resume"}</td>
            </tr>
          ))}
          {cutoffs.map(({ cgpa, jobs }) => (
            <tr key={cgpa}>
              <th scope="row">A CGPA of {cgpa}</th>
              <td data-number data-label="Jobs it would open">
                {jobs}
              </td>
              <td className="text-soft">The student can&apos;t change it, but a company could lower its cutoff</td>
            </tr>
          ))}
        </tbody>
      </Table>
      {note && (
        <div className="mt-6 max-w-160 rounded-xl bg-sunk p-4">
          <div className="flex items-center justify-between gap-4">
            <h3>A note to send</h3>
            <CopyButton text={note} />
          </div>
          <p className="mt-1">{note}</p>
          <p className="mt-2 text-small text-soft">Prism sends nothing by itself.</p>
        </div>
      )}
    </>
  );
}
