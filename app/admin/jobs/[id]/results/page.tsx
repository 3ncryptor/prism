import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 4.4: screen O4. Spec: buildPlan.md section 8.
export default async function ResultsPage() {
  await requireRole("ADMIN");

  return <h1>Results</h1>;
}
