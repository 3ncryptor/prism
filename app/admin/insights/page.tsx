import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 4.11: screen I1. Spec: buildPlan.md section 8.
export default async function SeasonPage() {
  await requireRole("ADMIN");

  return <h1>Season</h1>;
}
