import { requireRole } from "@/lib/auth/guard";

// Not built yet. Feature 4.12: screen I5. Spec: buildPlan.md section 8.
export default async function ExplorePage() {
  await requireRole("ADMIN");

  return <h1>Explore</h1>;
}
