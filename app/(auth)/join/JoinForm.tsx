"use client";

import { useState, type FormEvent } from "react";
import { FocusHeading } from "@/app/(auth)/_components/FocusHeading";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Message } from "@/components/ui/Status";
import { postJson } from "@/lib/http/postJson";

/** For someone an officer invited. The email address is known from the invitation. */
export function JoinForm({ token }: { token: string }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [step, setStep] = useState<"form" | "saving" | "saved">("form");
  const [error, setError] = useState<string>();

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(undefined);
    setStep("saving");
    const result = await postJson("/api/auth/accept-invite", { token, name, password });
    setStep(result.ok ? "saved" : "form");
    if (!result.ok) setError(Object.values(result.error.fields ?? {})[0] ?? result.error.message);
  }

  if (step === "saved") {
    return (
      <>
        <FocusHeading>Your account is ready</FocusHeading>
        <p>Sign in with the email address that was invited and your new password.</p>
        <ButtonLink href="/sign-in" look="main" wide>
          Sign in
        </ButtonLink>
      </>
    );
  }

  return (
    <>
      <h1>Join as a placement officer</h1>
      {error && <Message tone="bad">{error}</Message>}
      <form onSubmit={handleSubmit}>
        <Input label="Full name" autoComplete="name" required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} />
        <PasswordInput
          label="Password"
          hint="At least 8 characters"
          autoComplete="new-password"
          required
          minLength={8}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <Button type="submit" look="main" wide disabled={step === "saving"}>
          {step === "saving" ? "Saving…" : "Create account"}
        </Button>
      </form>
    </>
  );
}
