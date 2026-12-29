"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Message } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";
import type { Result } from "@/lib/http/result";

export function PasswordForm() {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<Extract<Result<never>, { ok: false }>["error"] | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setIsSaving(true);
    const result = await callApi("POST", "/api/account/change-password", form);
    // Every session has ended, this one too.
    if (result.ok) return router.replace("/sign-in");
    setError(result.error);
    setIsSaving(false);
  }

  return (
    <section>
      <h2>Change password</h2>
      <p className="mt-1 text-soft">You will be signed out on every device.</p>
      {error && !error.fields && <Message tone="bad">{error.message}</Message>}
      <form onSubmit={handleSubmit}>
        <PasswordInput
          label="Current password"
          name="currentPassword"
          autoComplete="current-password"
          required
          error={error?.fields?.currentPassword}
        />
        <PasswordInput
          label="New password"
          name="newPassword"
          autoComplete="new-password"
          required
          minLength={8}
          hint="At least 8 characters"
          error={error?.fields?.newPassword}
        />
        <FormActions>
          <Button type="submit" disabled={isSaving}>
            {isSaving ? "Saving…" : "Change password"}
          </Button>
        </FormActions>
      </form>
    </section>
  );
}
