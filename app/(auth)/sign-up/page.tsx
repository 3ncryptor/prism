"use client";

import { useState } from "react";
import Link from "next/link";

export default function SignUpPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSignInInstead, setShowSignInInstead] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setShowSignInInstead(false);

    if (password !== confirmPassword) {
      setError("Password and confirmation don't match.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const body = await response.json();
      if (!response.ok) {
        if (typeof body.error === "string" && body.error.includes("already exists")) {
          setShowSignInInstead(true);
        }
        throw new Error(body.error ?? "Something went wrong.");
      }
      setMessage(body.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div>
      <h1>Create an account</h1>

      {message ? (
        <p role="status">
          {message}
        </p>
      ) : (
        <form onSubmit={handleSubmit}>
          {error && (
            <div role="alert">
              <p>{error}</p>
              {showSignInInstead && (
                <Link href="/sign-in">
                  Sign in instead
                </Link>
              )}
            </div>
          )}
          <label>
            Name
            <input type="text" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Email
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label>
            Confirm password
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
            {isSubmitting ? "Creating account…" : "Create account"}
          </button>
        </form>
      )}

      <p>
        Already have an account?{" "}
        <Link href="/sign-in">
          Sign in
        </Link>
      </p>
    </div>
  );
}
