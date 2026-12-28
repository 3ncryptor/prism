import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 4.1: screen O1. Spec: buildPlan.md section 8.
export default async function CompaniesPage() {
  await requireRole("ADMIN");

  return <h1>Companies</h1>;
}
