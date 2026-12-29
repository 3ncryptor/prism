"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { downloadFile } from "@/app/admin/jobs/[id]/share/_components/downloadFile";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Message, Status } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";
import type { OutcomeAnswer } from "@/lib/services/outcomeService";

const MAX_NAMES = 5;

interface CompanyGetsItProps {
  jobId: string;
  company: string;
  students: { id: string; name: string; isSent: boolean; hasWarning: boolean }[];
  /** Such as "3 days ago". Null before the first time. */
  sent: string | null;
}

/** The file for the company. The officer sends it, so Prism only notes that it went out. */
export function CompanyGetsIt({ jobId, company, students, sent }: CompanyGetsItProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const unsent = students.filter(({ isSent }) => !isSent);
  const warned = students.filter(({ hasWarning }) => hasWarning).length;
  const more = students.length - MAX_NAMES;

  const send = async () => {
    setIsBusy(true);
    let problem = await downloadFile(`/api/admin/jobs/${jobId}/export?format=csv`);
    if (!problem && unsent.length > 0) {
      const result = await callApi<OutcomeAnswer>("POST", `/api/admin/jobs/${jobId}/outcomes`, {
        studentIds: unsent.map(({ id }) => id),
        stage: "SENT",
      });
      if (!result.ok) problem = `The file was saved, but the list is not marked as sent. ${result.error.message}`;
    }
    setError(problem);
    setIsBusy(false);
    router.refresh();
  };

  return (
    <section aria-labelledby="to-company">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="to-company">{company} gets the list</h2>
        {sent && <Status tone="good">Marked as sent {sent}</Status>}
      </div>
      <p className="mt-1.5 text-soft">One file with names, emails, groups, confidence and your notes. You send it, only to the company.</p>
      <ul className="mt-3.5 divide-y divide-line border-y border-line">
        {students.slice(0, MAX_NAMES).map(({ id, name, isSent }) => (
          <li key={id} className="flex justify-between gap-3 py-2">
            <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
            {sent && !isSent && <span className="flex-none text-small text-soft">Not sent yet</span>}
          </li>
        ))}
        {more > 0 && (
          <li className="py-2">
            <ButtonLink look="text" href={`/admin/jobs/${jobId}/shortlist`}>
              and {more} more
            </ButtonLink>
          </li>
        )}
      </ul>
      {warned > 0 && (
        <p className="mt-3">
          <Status tone="warning" icon="warning">
            {warned === 1 ? "One student may not want this job any more." : `${warned} students may not want this job any more.`}
          </Status>
        </p>
      )}
      <div className="mt-4.5 flex flex-wrap items-center gap-3">
        <Button look={unsent.length > 0 ? "main" : "plain"} onClick={send} disabled={isBusy}>
          {isBusy ? "Exporting…" : unsent.length > 0 ? "Export and mark as sent" : "Export again"}
        </Button>
        <a href={`/api/admin/jobs/${jobId}/export?format=print`} target="_blank" rel="noreferrer">
          Print<span className="visually-hidden">, opens in a new tab</span>
        </a>
      </div>
      {error && <Message tone="bad">{error}</Message>}
    </section>
  );
}
