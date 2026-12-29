"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Input } from "@/components/ui/Input";
import { Message } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";

interface PlaceFormProps {
  studentId: string;
  /** At the college, as 2026-12-29. */
  today: string;
}

/** For a job found outside Prism. An offer from a job here belongs to the outcomes of that job. */
export function PlaceForm({ studentId, today }: PlaceFormProps) {
  const router = useRouter();
  const page = `/admin/students/${studentId}`;
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<{ message: string; fields?: Record<string, string> }>();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    const { company, role, lakhs, on } = Object.fromEntries(new FormData(event.currentTarget));
    const input = { company, role, on, lakhs: lakhs === "" ? null : Number(lakhs) };
    const result = await callApi("PUT", `/api/admin/students/${studentId}/placement`, input);
    setIsSaving(false);
    if (!result.ok) return setError(result.error);
    router.replace(page);
    router.refresh();
  }

  const fields = error?.fields;
  return (
    <form onSubmit={handleSubmit} noValidate aria-label="Mark as placed" className="mt-6 max-w-160 rounded-xl bg-sunk p-4">
      <p className="mb-4 text-soft">For a job found outside Prism. The student is then left out of every new match.</p>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Input label="Company" name="company" maxLength={100} autoComplete="off" autoFocus error={fields?.company} />
        <Input label="Role" name="role" maxLength={100} autoComplete="off" error={fields?.role} />
        <Input label="Package, in lakh a year (optional)" name="lakhs" inputMode="decimal" autoComplete="off" error={fields?.lakhs} />
        <Input label="Day of the offer" name="on" type="date" defaultValue={today} max={today} error={fields?.on} />
      </div>
      {error && !fields && <Message tone="bad">{error.message}</Message>}
      <FormActions>
        <Button type="submit" look="main" disabled={isSaving}>
          {isSaving ? "Saving…" : "Mark as placed"}
        </Button>
        <ButtonLink look="text" href={page}>
          Cancel
        </ButtonLink>
      </FormActions>
    </form>
  );
}
