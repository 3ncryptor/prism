import type { Metadata } from "next";
import { OfficerFrame } from "@/app/admin/_components/OfficerFrame";
import { StudentFrame } from "@/app/student/_components/StudentFrame";
import { requireSignedIn } from "@/lib/auth/guard";

export const metadata: Metadata = { title: "Account" };

/** Both roles share this page, each inside the frame they know. */
export default async function AccountLayout({ children }: LayoutProps<"/account">) {
  const { user } = await requireSignedIn();

  if (user.role === "ADMIN") return <OfficerFrame email={user.email ?? "Account"}>{children}</OfficerFrame>;
  return <StudentFrame user={user}>{children}</StudentFrame>;
}
