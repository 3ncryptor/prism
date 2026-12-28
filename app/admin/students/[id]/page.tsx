import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 4.10: screen O10. Spec: buildPlan.md section 8.
export default async function StudentPage() {
  await requireRole("ADMIN");

  return <h1>Student</h1>;
}
