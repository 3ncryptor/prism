import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 4.11: screen I3. Spec: buildPlan.md section 8.
export default async function SkillsPage() {
  await requireRole("ADMIN");

  return <h1>Skills</h1>;
}
