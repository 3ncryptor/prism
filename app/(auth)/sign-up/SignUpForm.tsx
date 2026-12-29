"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { FocusHeading } from "@/app/(auth)/_components/FocusHeading";
import { ResendLink } from "@/app/(auth)/_components/ResendLink";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Message } from "@/components/ui/Status";
import { postJson } from "@/lib/http/postJson";

export function SignUpForm() {
  const [typed, setTyped] = useState({ name: "", email: "", password: "" });
  const [step, setStep] = useState<"form" | "sending" | "sent">("form");
  const [error, setError] = useState<string | null>(null);

  const bind = (name: keyof typeof typed) => ({
    name,
    value: typed[name],
    onChange: (event: ChangeEvent<HTMLInputElement>) => setTyped({ ...typed, [name]: event.target.value }),
  });

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setStep("sending");
    const result = await postJson("/api/auth/signup", typed);
    setStep(result.ok ? "sent" : "form");
    if (!result.ok) setError(result.error.message);
  }

  if (step === "sent") {
    return (
      <>
        <FocusHeading>Check your email</FocusHeading>
        <p>
          We sent a link to <strong>{typed.email}</strong>. Open it to finish.
        </p>
        <p className="text-soft">Not there after a minute? Check spam, or send another.</p>
        <ResendLink email={typed.email} />
        <p>
          Wrong address?{" "}
          <Button look="text" onClick={() => setStep("form")}>
            Change it
          </Button>
        </p>
      </>
    );
  }

  return (
    <>
      <h1>Create your account</h1>
      <p className="text-soft">For students. The placement team gets an invitation.</p>
      {error && <Message tone="bad">{error}</Message>}
      <form onSubmit={handleSubmit}>
        <Input label="Full name" autoComplete="name" required {...bind("name")} />
        <Input label="College email" type="email" autoComplete="email" required {...bind("email")} />
        <PasswordInput label="Password" hint="At least 8 characters" autoComplete="new-password" required minLength={8} {...bind("password")} />
        <Button type="submit" look="main" wide disabled={step === "sending"}>
          {step === "sending" ? "Creating account…" : "Create account"}
        </Button>
      </form>
      <p className="text-small text-soft">
        When a company&apos;s results are out, other students may see that you were shortlisted: your name and branch, never a score.
      </p>
      <p>
        Have one? <Link href="/sign-in">Sign in</Link>
      </p>
    </>
  );
}
