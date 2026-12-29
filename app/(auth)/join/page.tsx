import type { Metadata } from "next";
import { JoinForm } from "@/app/(auth)/join/JoinForm";

/** The link holds a secret, so it must not be sent on to another site. */
export const metadata: Metadata = { title: "Join the placement team", referrer: "no-referrer" };

export default async function JoinPage(props: PageProps<"/join">) {
  const { token } = await props.searchParams;
  if (typeof token === "string" && token) return <JoinForm token={token} />;

  return (
    <>
      <h1>This link is incomplete</h1>
      <p>Open the link from the email again, or ask the person who invited you for a new one.</p>
    </>
  );
}
