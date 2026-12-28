import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 4.10: screen O11. Spec: buildPlan.md section 8.
export default async function WhyPage() {
  await requireRole("ADMIN");

  return <h1>Why</h1>;
}
