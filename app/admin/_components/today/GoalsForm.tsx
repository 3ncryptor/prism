"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Input } from "@/components/ui/Input";
import { Message } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";
import type { Goals } from "@/lib/schemas/goals";

const FIELDS: { name: keyof Goals; label: string }[] = [
  { name: "placed", label: "Students placed, at least (%)" },
  { name: "neverShortlisted", label: "Never shortlisted, at most" },
  { name: "daysToShortlist", label: "Days from JD to list, at most" },
  { name: "offersPer10Sent", label: "Offers per 10 sent, at least" },
];

/** The whole team shares these. An empty field means no goal. */
export function GoalsForm({ goals }: { goals: Goals }) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<{ message: string; fields?: Record<string, string> }>();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    const form = new FormData(event.currentTarget);
    const read = (name: string) => {
      const text = String(form.get(name)).trim();
      return text === "" ? null : Number(text);
    };
    // Words are sent as NaN, which JSON turns into "no goal". Better to say so here.
    const wrong = FIELDS.filter(({ name }) => Number.isNaN(read(name)));
    const result =
      wrong.length > 0
        ? { ok: false as const, error: { message: "", fields: Object.fromEntries(wrong.map(({ name }) => [name, "Enter a number."])) } }
        : await callApi("PUT", "/api/admin/goals", Object.fromEntries(FIELDS.map(({ name }) => [name, read(name)])));
    setIsSaving(false);
    if (!result.ok) return setError(result.error);
    router.replace("/admin", { scroll: false });
    router.refresh();
  }

  const fields = error?.fields;
  return (
    <form onSubmit={handleSubmit} noValidate aria-label="Goals" className="mt-6 max-w-160 rounded-xl bg-sunk p-4">
      <p className="mb-4 text-soft">Everyone in the placement team sees the same goals. Leave a field empty for no goal.</p>
      <div className="grid gap-x-4 sm:grid-cols-2">
        {FIELDS.map(({ name, label }, index) => (
          <Input
            key={name}
            label={label}
            name={name}
            inputMode="decimal"
            autoComplete="off"
            autoFocus={index === 0}
            defaultValue={goals[name] ?? ""}
            error={fields?.[name]}
          />
        ))}
      </div>
      {error && !fields && <Message tone="bad">{error.message}</Message>}
      <FormActions>
        <Button type="submit" look="main" disabled={isSaving}>
          {isSaving ? "Saving…" : "Save goals"}
        </Button>
        <ButtonLink look="text" href="/admin" scroll={false}>
          Cancel
        </ButtonLink>
      </FormActions>
    </form>
  );
}
