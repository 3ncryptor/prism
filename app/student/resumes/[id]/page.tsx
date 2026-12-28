import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 2.6: screen S4. Spec: buildPlan.md section 8.
export default async function ResumePage() {
  await requireRole("STUDENT");

  return <h1>Resume</h1>;
}
