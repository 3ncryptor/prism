import { StudentFrame } from "@/app/student/_components/StudentFrame";
import { requireRole } from "@/lib/auth/guard";

export default async function StudentLayout({ children }: LayoutProps<"/student">) {
  const { user } = await requireRole("STUDENT");

  return <StudentFrame email={user.email ?? "Account"}>{children}</StudentFrame>;
}
