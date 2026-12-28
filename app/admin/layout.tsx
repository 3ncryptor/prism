import { OfficerFrame } from "@/app/admin/_components/OfficerFrame";
import { requireRole } from "@/lib/auth/guard";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const session = await requireRole("ADMIN");

  return <OfficerFrame email={session.user.email ?? "Account"}>{children}</OfficerFrame>;
}
