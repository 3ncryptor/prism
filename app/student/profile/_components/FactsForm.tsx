"use client";

import { useState, type FormEvent } from "react";
import { BranchField } from "@/app/student/profile/_components/BranchField";
import { readFacts } from "@/app/student/profile/_components/readFacts";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { FormActions } from "@/components/ui/FormActions";
import { Input } from "@/components/ui/Input";
import { Message } from "@/components/ui/Status";
import { branchLabel } from "@/lib/config/branches";
import { callApi } from "@/lib/http/postJson";
import type { Result } from "@/lib/http/result";
import type { Profile } from "@/lib/services/profileService";

const UNKNOWN = "Leave it empty if you are not sure. Empty means unknown, never zero.";

export function FactsForm({ profile }: { profile: Profile }) {
  const [isSaving, setIsSaving] = useState(false);
  const [result, setResult] = useState<Result<unknown> | null>(null);
  const errors = result?.ok === false ? result.error.fields : undefined;

  const { cgpa, branch, batch } = profile;
  const fixed = [
    { label: "Branch", value: branch?.source === "OFFICER" && branchLabel(branch.value) },
    { label: "Graduating", value: batch?.source === "OFFICER" && batch.value },
    { label: "CGPA", value: cgpa?.source === "OFFICER" && cgpa.value },
  ].filter(({ value }) => value);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setResult(await callApi("PUT", "/api/profile", readFacts(new FormData(event.currentTarget), profile)));
    setIsSaving(false);
  }

  return (
    <>
      {fixed.length > 0 && (
        <section className="mt-6 max-w-90 rounded-xl bg-sunk px-4 py-4">
          <dl className="grid gap-1">
            {fixed.map(({ label, value }) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-soft">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-small text-soft">From the placement team. Ask them if something is wrong.</p>
        </section>
      )}
      <form onSubmit={handleSubmit} noValidate className="mt-2 max-w-90">
        {branch?.source !== "OFFICER" && <BranchField saved={branch?.value ?? null} error={errors?.branch} />}
        {batch?.source !== "OFFICER" && (
          <Input
            label="Graduating"
            name="batch"
            inputMode="numeric"
            placeholder="2028"
            maxLength={20}
            defaultValue={batch?.value}
            error={errors?.batch && "Write the year, such as 2028."}
          />
        )}
        {cgpa?.source !== "OFFICER" && (
          <Input
            label="CGPA"
            name="cgpa"
            inputMode="decimal"
            maxLength={20}
            defaultValue={cgpa?.value}
            hint={UNKNOWN}
            error={errors?.cgpa && "CGPA is a number up to 10, such as 8.4."}
          />
        )}
        <Input label="Phone" name="phone" type="tel" autoComplete="tel" maxLength={30} defaultValue={profile.phone ?? ""} error={errors?.phone} />
        <Checkbox
          name="available"
          label="I'm available for placement"
          hint="Turn this off to be left out of new jobs."
          defaultChecked={profile.availableForPlacement}
        />
        {result?.ok && <Message tone="good">Facts saved.</Message>}
        {result?.ok === false && <Message tone="bad">{result.error.message}</Message>}
        <FormActions>
          <Button type="submit" look="main" disabled={isSaving}>
            {isSaving ? "Saving…" : "Save facts"}
          </Button>
        </FormActions>
      </form>
    </>
  );
}
