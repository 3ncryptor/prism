import type { Metadata } from "next";
import { ResetPasswordForm } from "@/app/(auth)/reset-password/ResetPasswordForm";
import { ButtonLink } from "@/components/ui/Button";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage(props: PageProps<"/reset-password">) {
  const { token } = await props.searchParams;
  if (typeof token === "string" && token) return <ResetPasswordForm token={token} />;

  return (
    <>
      <h1>This link is incomplete</h1>
      <p>Open the link from the email again, or ask for a new one.</p>
      <ButtonLink href="/forgot-password" look="main" wide>
        Get a new link
      </ButtonLink>
    </>
  );
}
