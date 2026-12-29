"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { callApi } from "@/lib/http/postJson";

/** Two steps and the password, because nobody can bring an account back. */
export function DeleteAccount({ isStudent }: { isStudent: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<"start" | "confirm" | "deleting">("start");
  const [error, setError] = useState<string>();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setStep("deleting");
    const result = await callApi("DELETE", "/api/account", form);
    if (result.ok) return router.replace("/");
    setError(result.error.message);
    setStep("confirm");
  }

  return (
    <section>
      <h2>Delete my account</h2>
      <p className="mt-1 text-soft">
        {isStudent ? "Your resumes, facts and results are removed." : "Your jobs and shortlists stay with the placement team."}
      </p>
      {step === "start" ? (
        <FormActions>
          <Button onClick={() => setStep("confirm")}>Delete my account…</Button>
        </FormActions>
      ) : (
        <form onSubmit={handleSubmit}>
          <PasswordInput
            label="Your password"
            name="currentPassword"
            autoComplete="current-password"
            required
            autoFocus
            hint="This can't be undone."
            error={error}
          />
          <FormActions>
            <Button type="submit" disabled={step === "deleting"}>
              {step === "deleting" ? "Deleting…" : "Yes, delete it"}
            </Button>
            <Button look="text" onClick={() => setStep("start")}>
              Keep my account
            </Button>
          </FormActions>
        </form>
      )}
    </section>
  );
}
