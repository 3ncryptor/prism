import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 4.11: screen I4. Spec: buildPlan.md section 8.
export default async function OutcomesPage() {
  await requireRole("ADMIN");

  return <h1>Outcomes</h1>;
}
