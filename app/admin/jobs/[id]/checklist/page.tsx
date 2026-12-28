import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 4.2: screen O3. Spec: buildPlan.md section 8.
export default async function ChecklistPage() {
  await requireRole("ADMIN");

  return <h1>Checklist</h1>;
}
