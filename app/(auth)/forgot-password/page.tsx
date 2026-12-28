"use client";

import { useState } from "react";
import Link from "next/link";
import { postJson } from "@/lib/http/postJson";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    const result = await postJson<{ message: string }>("/api/auth/forgot-password", { email });
    setIsSubmitting(false);
    if (result.ok) setMessage(result.data.message);
    else setError(result.error.message);
  }

  return (
    <div>
      <h1>Forgot password</h1>
      <p>
        Enter your account email and we&apos;ll send you a link to reset your password.
      </p>

      {message ? (
        <p role="status">
          {message}
        </p>
      ) : (
        <form onSubmit={handleSubmit}>
          {error && (
            <p role="alert">
              {error}
            </p>
          )}
          <label>
            Email
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Sending…" : "Send reset link"}
          </button>
        </form>
      )}

      <Link href="/sign-in">
        Back to sign in
      </Link>
    </div>
  );
}
