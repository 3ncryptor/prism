import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 2.6: screen S2. Spec: buildPlan.md section 8.
export default async function MyFactsPage() {
  await requireRole("STUDENT");

  return <h1>My facts</h1>;
}
