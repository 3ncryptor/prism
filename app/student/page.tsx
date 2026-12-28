import { requireRole } from "@/lib/auth/guard";

export default async function StudentHome() {
  await requireRole("STUDENT");

  return <h1>Student</h1>;
}
