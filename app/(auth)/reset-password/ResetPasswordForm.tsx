"use client";

import { useState } from "react";
import Link from "next/link";
import { postJson } from "@/lib/http/postJson";

interface ResetPasswordFormProps {
  token: string;
}

export function ResetPasswordForm({ token }: ResetPasswordFormProps) {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError("New password and confirmation don't match.");
      return;
    }
    setIsSubmitting(true);
    const result = await postJson("/api/auth/reset-password", { token, newPassword });
    setIsSubmitting(false);
    if (result.ok) setSuccess(true);
    else setError(result.error.message);
  }

  if (success) {
    return (
      <div>
        <h1>Reset password</h1>
        <p role="status">
          Your password has been reset.
        </p>
        <Link href="/sign-in">
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h1>Reset password</h1>

      <form onSubmit={handleSubmit}>
        {error && (
          <p role="alert">
            {error}
          </p>
        )}
        <label>
          New password
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
        </label>
        <label>
          Confirm new password
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
        </label>
        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Resetting…" : "Reset password"}
        </button>
      </form>
    </div>
  );
}
