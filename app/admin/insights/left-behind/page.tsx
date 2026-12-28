import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 4.11: screen I2. Spec: buildPlan.md section 8.
export default async function LeftBehindPage() {
  await requireRole("ADMIN");

  return <h1>Left behind</h1>;
}
