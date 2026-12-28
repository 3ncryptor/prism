"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Input } from "@/components/ui/Input";
import { Message } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";
import type { Result } from "@/lib/http/result";

interface NameFormProps {
  name: string;
  isStudent: boolean;
}

export function NameForm({ name, isStudent }: NameFormProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [result, setResult] = useState<Result<unknown> | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = new FormData(event.currentTarget).get("name");
    setIsSaving(true);
    setResult(await callApi("PATCH", "/api/account", { name: typed }));
    setIsSaving(false);
  }

  return (
    <form onSubmit={handleSubmit}>
      <Input
        label="Name"
        name="name"
        autoComplete="name"
        required
        maxLength={200}
        defaultValue={name}
        // The reader removes exactly this name from the text, so a short form would leave part of it in.
        hint={isStudent ? "Write it as on your resume. Prism removes it before any AI reads the resume." : undefined}
        error={result?.ok === false ? (result.error.fields?.name ?? result.error.message) : undefined}
      />
      {result?.ok && <Message tone="good">Name saved.</Message>}
      <FormActions>
        <Button type="submit" disabled={isSaving}>
          {isSaving ? "Saving…" : "Save name"}
        </Button>
      </FormActions>
    </form>
  );
}
