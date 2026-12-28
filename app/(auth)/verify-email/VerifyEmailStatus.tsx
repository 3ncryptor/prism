"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Status = "verifying" | "success" | "invalid";

interface VerifyEmailStatusProps {
  token: string | null;
}

export function VerifyEmailStatus({ token }: VerifyEmailStatusProps) {
  const [status, setStatus] = useState<Status>(token ? "verifying" : "invalid");
  const [resendEmail, setResendEmail] = useState("");
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [showResendForm, setShowResendForm] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    fetch("/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then((response) => {
        if (cancelled) return;
        setStatus(response.ok ? "success" : "invalid");
      })
      .catch(() => {
        if (!cancelled) setStatus("invalid");
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleResend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResendMessage(null);
    try {
      const response = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: resendEmail }),
      });
      const body = await response.json();
      setResendMessage(body.message ?? "If that account needs verifying, we've sent a new link.");
    } catch {
      setResendMessage("Something went wrong. Try again.");
    }
  }

  if (status === "verifying") {
    return (
      <div>
        <h1>Verifying your email…</h1>
      </div>
    );
  }

  if (status === "success") {
    return (
      <div>
        <h1>Email verified</h1>
        <p role="status">
          Your account is ready. Sign in to continue.
        </p>
        <Link
          href="/sign-in"
        >
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h1>Link invalid</h1>
      <p role="alert">
        This link is invalid or has expired.
      </p>

      {!showResendForm ? (
        <button type="button" onClick={() => setShowResendForm(true)}>
          Request a new link
        </button>
      ) : resendMessage ? (
        <p role="status">
          {resendMessage}
        </p>
      ) : (
        <form onSubmit={handleResend}>
          <input
            type="email"
            required
            placeholder="Your email"
            value={resendEmail}
            onChange={(e) => setResendEmail(e.target.value)}
          />
          <button type="submit">Send new link</button>
        </form>
      )}
    </div>
  );
}
