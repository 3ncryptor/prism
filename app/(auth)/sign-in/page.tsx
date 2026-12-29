import type { Metadata } from "next";
import Link from "next/link";
import { SignInForm } from "@/app/(auth)/sign-in/SignInForm";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <>
      <h1>Welcome back</h1>
      <p className="text-soft">One sign-in for students and the placement team.</p>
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
