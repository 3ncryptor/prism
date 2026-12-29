"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { EVENT_STAGES, eventWords, recordOutcome, type Event } from "@/app/admin/jobs/[id]/outcomes/_components/recordOutcome";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Message } from "@/components/ui/Status";
import { TextArea } from "@/components/ui/TextArea";
import { REASON_NAMES } from "@/lib/results/words";
import { STOP_REASONS } from "@/lib/schemas/shortlist";
import type { OutcomeAnswer } from "@/lib/services/outcomeService";

const PROBLEMS = {
  FURTHER: "already further than this",
  NOT_SENT: "was not sent to the company",
  ACCEPTED: "already accepted the offer",
} as const;

/** Names or emails from the company's mail, in one go. */
export function PasteReply({ jobId, today }: { jobId: string; today: string }) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<{ message: string; fields?: Record<string, string> }>();
  const [done, setDone] = useState<{ answer: OutcomeAnswer; event: Event; on: string }>();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { pasted, what, on } = Object.fromEntries(new FormData(event.currentTarget)) as { pasted: string; what: Event; on: string };
    setIsSaving(true);
    const result = await recordOutcome(jobId, { pasted }, what, { on });
    setIsSaving(false);
    setError(result.ok ? undefined : result.error);
    if (!result.ok) return;
    setDone({ answer: result.data, event: what, on });
    router.refresh();
  }

  async function choose(text: string, studentId: string) {
    if (!done) return;
    const result = await recordOutcome(jobId, { studentIds: [studentId] }, done.event, { on: done.on });
    if (!result.ok) return setError(result.error);
    const { recorded, skipped } = result.data;
    setDone({
      ...done,
      answer: {
        recorded: [...done.answer.recorded, ...recorded],
        skipped: [...done.answer.skipped, ...skipped],
        notMatched: done.answer.notMatched.filter((one) => one.text !== text),
      },
    });
    router.refresh();
  }

  const box = "mt-6 max-w-160 rounded-xl bg-sunk p-4";
  const close = `/admin/jobs/${jobId}/outcomes`;
  if (done) {
    const { recorded, skipped, notMatched } = done.answer;
    return (
      <section aria-label="What was recorded" className={box}>
        <Message tone={recorded.length > 0 ? "good" : "bad"}>
          {recorded.length} {recorded.length === 1 ? "student" : "students"} recorded: {eventWords(done.event)}
        </Message>
        {skipped.map(({ studentId, name, problem }) => (
          <p key={studentId} className="mt-2">
            {name} {PROBLEMS[problem]}, so nothing changed.
          </p>
        ))}
        {notMatched.map(({ text, problem, students }) => (
          <div key={text} className="mt-4 wrap-anywhere">
            <p>
              <b className="font-medium">{text}</b> {problem === "SEVERAL" ? "could be more than one student." : "is not a name on this list."}
              {students.length > 0 && " Who is it?"}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {students.map(({ studentId, name, email }) => (
                <Button key={studentId} onClick={() => void choose(text, studentId)}>
                  {name}, {email}
                </Button>
              ))}
            </div>
          </div>
        ))}
        {error && <Message tone="bad">{error.message}</Message>}
        <FormActions>
          <ButtonLink href={close}>Done</ButtonLink>
          <Button look="text" onClick={() => setDone(undefined)}>
            Paste another
          </Button>
        </FormActions>
      </section>
    );
  }

  const fields = error?.fields;
  return (
    <form onSubmit={handleSubmit} noValidate aria-label="Paste a reply" className={box}>
      <TextArea
        label="Names or emails from the company"
        name="pasted"
        rows={6}
        autoFocus
        hint="One on each line, or with commas between them."
        error={fields?.pasted}
      />
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Select label="What happened to them" name="what" defaultValue="INTERVIEWED" error={fields?.stage ?? fields?.reason}>
          <optgroup label="They went on">
            {EVENT_STAGES.map((stage) => (
              <option key={stage} value={stage}>
                {eventWords(stage)}
              </option>
            ))}
          </optgroup>
          <optgroup label="They stopped">
            {STOP_REASONS.map((reason) => (
              <option key={reason} value={reason}>
                {REASON_NAMES[reason]}
              </option>
            ))}
          </optgroup>
        </Select>
        <Input label="Day" name="on" type="date" defaultValue={today} max={today} error={fields?.on} />
      </div>
      {error && !fields && <Message tone="bad">{error.message}</Message>}
      <FormActions>
        <Button type="submit" look="main" disabled={isSaving}>
          {isSaving ? "Recording…" : "Record"}
        </Button>
        <ButtonLink look="text" href={close}>
          Cancel
        </ButtonLink>
      </FormActions>
    </form>
  );
}
