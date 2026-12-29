"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { errorFor, readAliases } from "@/app/admin/settings/_components/skillFields";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Input } from "@/components/ui/Input";
import { Message } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";
import type { Result } from "@/lib/http/result";
import type { SkillRow } from "@/lib/services/skillService";

/** The team adds ways to write a skill. The ones that come with Prism stay. */
export function EditSkillForm({ skill }: { skill: SkillRow }) {
  const { name, label, aliases, addedAliases, implies, isAdded, jobs } = skill;
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<{ message: string; fields?: Record<string, string> }>();
  const shipped = aliases.filter((alias) => !addedAliases.includes(alias));

  async function send(work: Promise<Result<unknown>>) {
    setError(undefined);
    setIsSaving(true);
    const result = await work;
    if (result.ok) {
      router.push("/admin/settings");
      return router.refresh();
    }
    setError(result.error);
    setIsSaving(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = String(new FormData(event.currentTarget).get("aliases"));
    void send(callApi("PATCH", "/api/admin/skills", { name, aliases: readAliases(typed) }));
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-8 max-w-120">
      <h2>{label}</h2>
      {implies.length > 0 && <p className="mt-2">Also proves {implies.join(", ")}.</p>}
      {shipped.length > 0 && <p className="mt-2">Prism already knows it as {shipped.join(", ")}.</p>}
      {error && !errorFor("aliases", error.fields) && <Message tone="bad">{error.message}</Message>}
      <Input
        label={shipped.length > 0 ? "More ways to write it" : "Also written as"}
        name="aliases"
        hint="Separate with commas. Leave out everyday words, because Prism finds them in every resume."
        defaultValue={addedAliases.join(", ")}
        autoComplete="off"
        error={errorFor("aliases", error?.fields)}
      />
      <p className="mt-4 text-small text-soft">It counts from the next matching run, also for resumes that were read before.</p>
      <FormActions>
        <Button type="submit" look="main" disabled={isSaving}>
          {isSaving ? "Saving…" : "Save"}
        </Button>
        <ButtonLink look="text" href="/admin/settings">
          Cancel
        </ButtonLink>
        {isAdded && jobs === 0 && (
          <Button look="text" disabled={isSaving} onClick={() => void send(callApi("DELETE", "/api/admin/skills", { name }))}>
            Remove skill
          </Button>
        )}
      </FormActions>
    </form>
  );
}
