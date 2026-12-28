import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 4.1: screen O2. Spec: buildPlan.md section 8.
export default async function CompanyPage() {
  await requireRole("ADMIN");

  return <h1>Company</h1>;
}
