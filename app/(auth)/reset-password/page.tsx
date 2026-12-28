import Link from "next/link";
import { ResetPasswordForm } from "@/app/(auth)/reset-password/ResetPasswordForm";

export default async function ResetPasswordPage(props: PageProps<"/reset-password">) {
  const { token } = await props.searchParams;
  const rawToken = typeof token === "string" ? token : null;

  if (!rawToken) {
    return (
      <div>
        <h1>Reset password</h1>
        <p role="alert">
          This password reset link is invalid or has expired.
        </p>
        <Link href="/forgot-password">
          Request a new link
        </Link>
      </div>
    );
  }

  return <ResetPasswordForm token={rawToken} />;
}
