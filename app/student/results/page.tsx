import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 4.6: screen S3. Spec: buildPlan.md section 8.
export default async function MyResultsPage() {
  await requireRole("STUDENT");

  return <h1>My results</h1>;
}
