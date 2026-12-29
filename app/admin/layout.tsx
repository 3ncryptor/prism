import { after } from "next/server";
import { OfficerFrame } from "@/app/admin/_components/OfficerFrame";
import { wakeAi } from "@/lib/ai-client/client";
import { requireRole } from "@/lib/auth/guard";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const session = await requireRole("ADMIN");
  after(wakeAi); // so that a match starts at once when the officer asks for one

  return <OfficerFrame email={session.user.email ?? "Account"}>{children}</OfficerFrame>;
}
