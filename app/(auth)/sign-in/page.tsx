import Link from "next/link";
import { authenticate, resendVerificationAction } from "@/app/(auth)/sign-in/actions";

export default async function SignInPage(props: PageProps<"/sign-in">) {
  const { error, resent } = await props.searchParams;

  return (
    <div>
      <h1>Sign in</h1>

      {error === "2" ? (
        <div id="signin-error" role="alert">
          <p>Your email isn&apos;t verified yet.</p>
          <form action={resendVerificationAction}>
            <input name="email" type="email" placeholder="Your email" required />
            <button type="submit">
              Resend verification email
            </button>
          </form>
        </div>
      ) : error === "3" ? (
        <p id="signin-error" role="alert">
          Too many failed attempts. Try again in 15 minutes.
        </p>
      ) : error ? (
        <p id="signin-error" role="alert">
          Invalid email or password.
        </p>
      ) : null}

      {resent && (
        <p role="status">
          If that account needs verifying, we&apos;ve sent a new link.
        </p>
      )}

      <form action={authenticate}>
        <label>
          Email
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "signin-error" : undefined}
          />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "signin-error" : undefined}
          />
        </label>
        <button type="submit">
          Sign in
        </button>
      </form>

      <div>
        <Link href="/forgot-password">
          Forgot password?
        </Link>
        <p>
          Don&apos;t have an account?{" "}
          <Link href="/sign-up">
            Sign up
          </Link>
        </p>
      </div>
    </div>
  );
}
