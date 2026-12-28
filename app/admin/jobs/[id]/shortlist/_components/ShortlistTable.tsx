"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { downloadFile } from "@/app/admin/jobs/[id]/shortlist/_components/downloadFile";
import { NoteField } from "@/app/admin/jobs/[id]/shortlist/_components/NoteField";
import { ConfidenceChip } from "@/components/shared/ConfidenceChip";
import { Button } from "@/components/ui/Button";
import { Message, Status } from "@/components/ui/Status";
import { Table } from "@/components/ui/Table";
import { toCells } from "@/lib/export/shortlistCsv";
import { callApi } from "@/lib/http/postJson";
import type { ShortlistRow } from "@/lib/services/shortlistService";
import styles from "./ShortlistTable.module.css";

const WARNINGS = {
  WITHDREW: "Not available for placement any more",
  PLACED: "Accepted another offer",
} as const;

/** The list before it goes to the company. The export has the same rows and columns. */
export function ShortlistTable({ jobId, rows }: { jobId: string; rows: ShortlistRow[] }) {
  const router = useRouter();
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  /** Notes on their way to the server. The export waits for them, or it would miss the last one. */
  const saving = useRef(new Set<Promise<unknown>>());
  const path = (studentId: string) => `/api/admin/jobs/${jobId}/shortlist/${studentId}`;

  const saveNote = async (studentId: string, note: string): Promise<string | null> => {
    const call = callApi("PUT", path(studentId), { note });
    saving.current.add(call);
    const result = await call;
    saving.current.delete(call);
    return result.ok ? null : result.error.message;
  };
  const remove = async ({ studentId, name }: ShortlistRow) => {
    const result = await callApi("DELETE", path(studentId));
    setMessage(result.ok ? { tone: "good", text: `${name} is off the shortlist.` } : { tone: "bad", text: result.error.message });
    router.refresh();
  };
  const exportList = async () => {
    setIsExporting(true);
    await Promise.all(saving.current);
    const error = await downloadFile(`/api/admin/jobs/${jobId}/export?format=csv`);
    setMessage(error ? { tone: "bad", text: error } : { tone: "good", text: "Exported. The file has the rows below." });
    setIsExporting(false);
  };

  const warned = rows.filter(({ warning }) => warning).length;
  return (
    <>
      <div className={styles.top}>
        <h2>
          {rows.length} {rows.length === 1 ? "student" : "students"} ready to send
        </h2>
        <div className={styles.actions}>
          <a href={`/api/admin/jobs/${jobId}/export?format=print`} target="_blank" rel="noreferrer">
            Print<span className="visually-hidden">, opens in a new tab</span>
          </a>
          <Button look="main" onClick={exportList} disabled={isExporting}>
            {isExporting ? "Exporting…" : "Export"}
          </Button>
        </div>
      </div>
      {warned > 0 && (
        <p className={styles.warning}>
          <Status tone="warning" icon="warning">
            {warned === 1 ? "One student may not want this job any more." : `${warned} students may not want this job any more.`} Check before you send the list.
          </Status>
        </p>
      )}
      {message && <Message tone={message.tone}>{message.text}</Message>}
      <div className={styles.table}>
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
                <span className="visually-hidden">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const cells = toCells(row);
              return (
                <tr key={row.studentId}>
                  <th scope="row" className={styles.student}>
                    {cells.student}
                    <span className="muted small">{cells.email}</span>
                    {row.warning && (
                      <Status tone="warning" icon="warning">
                        {WARNINGS[row.warning]}
                      </Status>
                    )}
                  </th>
                  <td data-label="Group">{cells.group}</td>
                  <td data-label="Core">{cells.core}</td>
                  <td data-label="Confidence">{row.confidence && <ConfidenceChip level={row.confidence} />}</td>
                  <td className={styles.note}>
                    <NoteField name={cells.student} saved={row.note} onSave={(note) => saveNote(row.studentId, note)} />
                  </td>
                  <td className={styles.reason}>
                    {cells.reason && (
                      <>
                        <span className={`muted small ${styles.phoneLabel}`}>Why added: </span>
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
      <p className={`muted small ${styles.table}`}>The export holds these columns, names and emails. Send it only to the company.</p>
    </>
  );
}
