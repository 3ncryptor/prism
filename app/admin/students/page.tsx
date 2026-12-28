import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 4.7: screen O9. Spec: buildPlan.md section 8.
export default async function StudentsByRolePage() {
  await requireRole("ADMIN");

  return <h1>Students by role</h1>;
}
