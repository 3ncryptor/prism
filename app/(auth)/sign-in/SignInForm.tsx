"use client";

import { useActionState } from "react";
import { ResendLink } from "@/app/(auth)/_components/ResendLink";
import { authenticate, type SignInState } from "@/app/(auth)/sign-in/actions";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Message } from "@/components/ui/Status";

const NOTHING_YET: SignInState = { problem: null, email: "" };

/** Never says which of the two was wrong, because that would tell a stranger who has an account. */
const PROBLEM_TEXT = {
  WRONG: "That email or password isn't right.",
  BLOCKED: "Too many failed attempts. Try again in 15 minutes.",
  UNVERIFIED: "Your email isn't verified yet. Open the link we sent you, or ask for another.",
};

export function SignInForm() {
  const [{ problem, email }, action, isPending] = useActionState(authenticate, NOTHING_YET);

  return (
    <>
      {problem && (
        <Message id="signin-error" tone="bad">
          {PROBLEM_TEXT[problem]}
        </Message>
      )}
      {problem === "UNVERIFIED" && <ResendLink email={email} />}
      <form action={action}>
        <Input label="Email" name="email" type="email" autoComplete="email" required defaultValue={email} />
        <PasswordInput label="Password" name="password" autoComplete="current-password" required />
        <Button type="submit" look="main" wide disabled={isPending}>
          {isPending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </>
  );
}
