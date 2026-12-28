import type { Metadata } from "next";
import Link from "next/link";
import { SignInForm } from "@/app/(auth)/sign-in/SignInForm";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <>
      <h1>Sign in</h1>
      <SignInForm />
      <p>
        <Link href="/forgot-password">Forgot password?</Link>
      </p>
      <p>
        New here? <Link href="/sign-up">Sign up</Link>
      </p>
    </>
  );
}
