import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 4.6: screen O8. Spec: buildPlan.md section 8.
export default async function SettingsPage() {
  await requireRole("ADMIN");

  return <h1>Settings</h1>;
}
