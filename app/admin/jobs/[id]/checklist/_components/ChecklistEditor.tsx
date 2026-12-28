"use client";

import { useState, type ReactNode } from "react";
import { JobHeader } from "@/app/admin/jobs/[id]/_components/JobHeader";
import { ApproveBar } from "@/app/admin/jobs/[id]/checklist/_components/ApproveBar";
import { ChecklistItems } from "@/app/admin/jobs/[id]/checklist/_components/ChecklistItems";
import { ConflictPanel } from "@/app/admin/jobs/[id]/checklist/_components/ConflictPanel";
import { DraftNotes } from "@/app/admin/jobs/[id]/checklist/_components/DraftNotes";
import { EligibilityRules } from "@/app/admin/jobs/[id]/checklist/_components/EligibilityRules";
import { problemWith } from "@/app/admin/jobs/[id]/checklist/_components/checklistEdits";
import { useChecklistDraft } from "@/app/admin/jobs/[id]/checklist/_components/useChecklistDraft";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Message } from "@/components/ui/Status";
import { timeAgo } from "@/lib/format/timeAgo";
import type { ChecklistView } from "@/lib/services/jobService";
import type { SkillName } from "@/lib/skills";
import styles from "./ChecklistEditor.module.css";

interface ChecklistEditorProps {
  job: { id: string; title: string; shortlisted: number };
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
        job={job}
        company={company}
        tab="checklist"
        status={isLocked || (isApproved && !draft.isChanged) ? version : `${version}. ${saving}`}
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
      <DraftNotes checklist={base} />
      <div className={styles.columns}>
        <ChecklistItems items={content.items} skills={skills} isLocked={isLocked} onChange={(items) => draft.change({ items })} />
        <EligibilityRules jobId={job.id} rules={content.rules} isLocked={isLocked} onChange={(rules) => draft.change({ rules })} />
      </div>
      <ApproveBar
        jobId={job.id}
        checklist={base}
        hasMust={content.items.some(({ kind }) => kind === "MUST")}
        isWaiting={draft.isChanged || draft.isBusy || theirs !== null}
        isApproving={draft.isApproving}
        isReopened={isReopened}
        onApprove={async () => {
          if (await draft.approve()) setIsReopened(false);
        }}
        onReopen={setIsReopened}
      />
    </>
  );
}
