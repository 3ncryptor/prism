import type { Metadata } from "next";
import Link from "next/link";
import { EmailForm } from "@/app/(auth)/_components/EmailForm";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1>Forgot your password?</h1>
      <p className="text-soft">Enter your email and we&apos;ll send a link to choose a new one.</p>
      <EmailForm sendTo="/api/auth/forgot-password" button="Send the link" />
      <p>
        <Link href="/sign-in">Back to sign in</Link>
      </p>
    </>
  );
}
