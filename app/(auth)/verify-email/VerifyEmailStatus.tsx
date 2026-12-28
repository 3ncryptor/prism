"use client";

import { useEffect, useState } from "react";
import { EmailForm } from "@/app/(auth)/_components/EmailForm";
import { FocusHeading } from "@/app/(auth)/_components/FocusHeading";
import { ButtonLink } from "@/components/ui/Button";
import { postJson } from "@/lib/http/postJson";

interface VerifyEmailStatusProps {
  token: string | null;
}

export function VerifyEmailStatus({ token }: VerifyEmailStatusProps) {
  const [status, setStatus] = useState<"checking" | "verified" | "invalid">(token ? "checking" : "invalid");

  useEffect(() => {
    if (!token) return;
    let hasLeft = false;
    void postJson("/api/auth/verify-email", { token }).then((result) => {
      if (!hasLeft) setStatus(result.ok ? "verified" : "invalid");
    });
    return () => {
      hasLeft = true;
    };
  }, [token]);

  if (status === "checking") return <h1>Checking your link…</h1>;

  if (status === "verified") {
    return (
      <>
        <FocusHeading>Email verified</FocusHeading>
        <p>Your account is ready.</p>
        <ButtonLink href="/sign-in" look="main" wide>
          Sign in
        </ButtonLink>
      </>
    );
  }

  return (
    <>
      <FocusHeading>This link doesn&apos;t work</FocusHeading>
      <p>A link works once, for 24 hours. Enter your email and we&apos;ll send another.</p>
      <EmailForm sendTo="/api/auth/resend-verification" button="Send a new link" />
    </>
  );
}
