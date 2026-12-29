import type { Metadata } from "next";
import { FactsForm } from "@/app/student/profile/_components/FactsForm";
import { requireRole } from "@/lib/auth/guard";
import { getProfile } from "@/lib/services/profileService";

export const metadata: Metadata = { title: "Facts" };

/** S2. Spec: buildPlan.md section 8.8. */
export default async function MyFactsPage() {
  const { user } = await requireRole("STUDENT");

  return (
    <>
      <h1>Companies filter on these, so check them</h1>
      <p className="mt-1 text-soft">Prism uses them to work out which jobs you can apply for.</p>
      <FactsForm profile={await getProfile(user.id)} />
    </>
  );
}
