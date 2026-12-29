"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { NoteField } from "@/app/admin/jobs/[id]/shortlist/_components/NoteField";
import { ConfidenceChip } from "@/components/shared/ConfidenceChip";
import { Headline } from "@/components/layout/Headline";
import { Button } from "@/components/ui/Button";
import { Message, Status } from "@/components/ui/Status";
import { Table } from "@/components/ui/Table";
import { cn } from "@/lib/cn";
import { toCells } from "@/lib/export/shortlistCsv";
import { callApi } from "@/lib/http/postJson";
import type { ShortlistRow } from "@/lib/services/shortlistService";

const WARNINGS = {
  WITHDREW: "Not available for placement any more",
  PLACED: "Accepted another offer",
} as const;

/** The list before it goes to the company. The export has the same rows and columns. */
export function ShortlistTable({ jobId, rows }: { jobId: string; rows: ShortlistRow[] }) {
  const router = useRouter();
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const path = (studentId: string) => `/api/admin/jobs/${jobId}/shortlist/${studentId}`;

  const saveNote = async (studentId: string, note: string): Promise<string | null> => {
    const result = await callApi("PUT", path(studentId), { note });
    return result.ok ? null : result.error.message;
  };
  const remove = async ({ studentId, name }: ShortlistRow) => {
    const result = await callApi("DELETE", path(studentId));
    setMessage(result.ok ? { tone: "good", text: `${name} is off the shortlist.` } : { tone: "bad", text: result.error.message });
    router.refresh();
  };
  const warned = rows.filter(({ warning }) => warning).length;
  return (
    <>
      <div className="mt-8">
        <Headline summary="The company gets this list with your notes. Take off anyone you are not sure about.">
          {rows.length} {rows.length === 1 ? "student" : "students"} on the list
        </Headline>
      </div>
      {warned > 0 && (
        <p className="mt-4">
          <Status tone="warning" icon="warning">
            {warned === 1 ? "One student may not want this job any more." : `${warned} students may not want this job any more.`} Check before you
            send the list.
          </Status>
        </p>
      )}
      {message && <Message tone={message.tone}>{message.text}</Message>}
      <div className="mt-4">
        <Table caption="Shortlist" stacks>
          <thead>
            <tr>
              <th scope="col">Student</th>
              <th scope="col">Group</th>
              <th scope="col">Core</th>
              <th scope="col">Confidence</th>
              <th scope="col">Note</th>
              <th scope="col">Why added</th>
              <th scope="col">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const cells = toCells(row);
              return (
                <tr key={row.studentId}>
                  <th scope="row" className="wrap-anywhere sm:max-w-70">
                    <Link href={`/admin/students/${row.studentId}`}>{cells.student}</Link>
                    <span className="block text-small font-normal text-soft">{cells.email}</span>
                    {row.warning && (
                      <Status tone="warning" icon="warning">
                        {WARNINGS[row.warning]}
                      </Status>
                    )}
                  </th>
                  <td data-label="Group">{cells.group}</td>
                  <td data-label="Core">{cells.core}</td>
                  <td data-label="Confidence">{row.confidence && <ConfidenceChip level={row.confidence} />}</td>
                  <td className="min-w-44">
                    <NoteField name={cells.student} saved={row.note} onSave={(note) => saveNote(row.studentId, note)} />
                  </td>
                  <td className={cn("wrap-anywhere sm:max-w-52", !cells.reason && "max-sm:hidden!")}>
                    {cells.reason && (
                      <>
                        <span className="text-small text-soft sm:hidden">Why added: </span>
                        {cells.reason}
                      </>
                    )}
                  </td>
                  <td>
                    <Button look="text" onClick={() => remove(row)} aria-label={`Remove ${cells.student}`}>
                      Remove
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </div>
    </>
  );
}
