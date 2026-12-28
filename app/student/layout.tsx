import { StudentFrame } from "@/app/student/_components/StudentFrame";
import { requireRole } from "@/lib/auth/guard";

export default async function StudentLayout({ children }: LayoutProps<"/student">) {
  await requireRole("STUDENT");

  return <StudentFrame>{children}</StudentFrame>;
}
