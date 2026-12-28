import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 7.1: screen O7. Spec: buildPlan.md section 8.
export default async function QualityAndLimitsPage() {
  await requireRole("ADMIN");

  return <h1>Quality and limits</h1>;
}
