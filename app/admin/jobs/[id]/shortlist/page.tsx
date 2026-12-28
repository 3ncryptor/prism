import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 4.5: screen O5. Spec: buildPlan.md section 8.
export default async function ShortlistPage() {
  await requireRole("ADMIN");

  return <h1>Shortlist</h1>;
}
