"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { FocusHeading } from "@/app/(auth)/_components/FocusHeading";
import { Button, ButtonLink } from "@/components/ui/Button";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Message } from "@/components/ui/Status";
import { postJson } from "@/lib/http/postJson";

interface ResetPasswordFormProps {
  token: string;
}

export function ResetPasswordForm({ token }: ResetPasswordFormProps) {
  const [newPassword, setNewPassword] = useState("");
  const [step, setStep] = useState<"form" | "saving" | "saved">("form");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setStep("saving");
    const result = await postJson("/api/auth/reset-password", { token, newPassword });
    setStep(result.ok ? "saved" : "form");
    if (!result.ok) setError(result.error.message);
  }

  if (step === "saved") {
    return (
      <>
        <FocusHeading>Password saved</FocusHeading>
        <p>You were signed out everywhere. Sign in with the new password.</p>
        <ButtonLink href="/sign-in" look="main" wide>
          Sign in
        </ButtonLink>
      </>
    );
  }

  return (
    <>
      <h1>Choose a new password</h1>
      {error && <Message tone="bad">{error}</Message>}
      <form onSubmit={handleSubmit}>
        <PasswordInput
          label="New password"
          hint="At least 8 characters"
          autoComplete="new-password"
          required
          minLength={8}
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
        />
        <Button type="submit" look="main" wide disabled={step === "saving"}>
          {step === "saving" ? "Saving…" : "Save password"}
        </Button>
      </form>
      <p>
        Link expired? <Link href="/forgot-password">Get a new one</Link>
      </p>
    </>
  );
}
