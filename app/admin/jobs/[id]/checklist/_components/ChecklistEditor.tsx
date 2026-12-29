"use client";

import { useState, type ReactNode } from "react";
import { JobHeader } from "@/app/admin/jobs/[id]/_components/JobHeader";
import { ApproveAction } from "@/app/admin/jobs/[id]/checklist/_components/ApproveAction";
import { ChecklistItems } from "@/app/admin/jobs/[id]/checklist/_components/ChecklistItems";
import { ConflictPanel } from "@/app/admin/jobs/[id]/checklist/_components/ConflictPanel";
import { DraftNotes } from "@/app/admin/jobs/[id]/checklist/_components/DraftNotes";
import { EligibilityRules } from "@/app/admin/jobs/[id]/checklist/_components/EligibilityRules";
import { problemWith } from "@/app/admin/jobs/[id]/checklist/_components/checklistEdits";
import { useChecklistDraft } from "@/app/admin/jobs/[id]/checklist/_components/useChecklistDraft";
import { Headline } from "@/components/layout/Headline";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Message } from "@/components/ui/Status";
import { timeAgo } from "@/lib/format/timeAgo";
import type { ChecklistView, JobSteps } from "@/lib/services/jobService";
import type { SkillName } from "@/lib/skills";

interface ChecklistEditorProps {
  job: { id: string; title: string; shortlisted: number; steps: JobSteps; matchedVersion: number | null };
  company: { id: string; name: string };
  checklist: ChecklistView;
  skills: SkillName[];
  /** From the server, so both sides write the same times. */
  now: Date;
  /** Shown above the list, such as why Prism could not draft it. */
  children: ReactNode;
}

/** Holds the checklist while it is edited. Everything below only shows it and reports changes. */
export function ChecklistEditor({ job, company, checklist, skills, now, children }: ChecklistEditorProps) {
  const draft = useChecklistDraft(job.id, checklist);
  const [isReopened, setIsReopened] = useState(false);
  const { base, content, theirs, error } = draft;
  const isApproved = base.status === "APPROVED";
  const isLocked = (isApproved && !isReopened) || draft.isApproving || theirs !== null;
  const problem = problemWith(content);

  const approvedAt = base.approvedAt && timeAgo(new Date(base.approvedAt), now);
  const version = isApproved ? `Version ${base.version}, approved ${approvedAt}` : `Draft ${base.version}, not approved`;
  const saving = draft.isBusy ? "Saving…" : !draft.isChanged ? "Saved" : (problem ?? "Not saved yet");

  return (
    <>
      <JobHeader
        job={{ ...job, steps: { ...job.steps, criteria: isApproved } }}
        company={company}
        step="criteria"
        status={isLocked || (isApproved && !draft.isChanged) ? version : `${version}. ${saving}`}
        action={
          <ApproveAction
            jobId={job.id}
            isApproved={isApproved}
            isMatched={job.matchedVersion === base.version}
            hasMust={content.items.some(({ kind }) => kind === "MUST")}
            isWaiting={draft.isChanged || draft.isBusy || theirs !== null}
            isApproving={draft.isApproving}
            isReopened={isReopened}
            onApprove={async () => {
              if (await draft.approve()) setIsReopened(false);
            }}
            onReopen={setIsReopened}
          />
        }
      />
      {children}
      {error && (
        <>
          <Message tone="bad">{error} Your changes are still on this page.</Message>
          <FormActions>
            <Button onClick={draft.retry}>Try again</Button>
          </FormActions>
        </>
      )}
      {theirs && <ConflictPanel mine={content} theirs={theirs} onLoadTheirs={draft.loadTheirs} onKeepMine={draft.keepMine} />}
      <div className="mt-8">
        <Headline
          summary={
            isReopened
              ? "Your first change starts a new draft. The approved version stays as it is."
              : "Prism drafted this from the JD. Open a requirement to see the line it came from."
          }
        >
          Is this what {company.name} wants?
        </Headline>
      </div>
      <DraftNotes checklist={base} />
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-8 min-[1000px]:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <ChecklistItems items={content.items} skills={skills} isLocked={isLocked} onChange={(items) => draft.change({ items })} />
        <EligibilityRules jobId={job.id} rules={content.rules} isLocked={isLocked} onChange={(rules) => draft.change({ rules })} />
      </div>
    </>
  );
}
