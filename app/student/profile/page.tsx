import type { Metadata } from "next";
import { FactsForm } from "@/app/student/profile/_components/FactsForm";
import { PageHeader } from "@/components/layout/PageHeader";
import { requireRole } from "@/lib/auth/guard";
import { getProfile } from "@/lib/services/profileService";

export const metadata: Metadata = { title: "My facts" };

/** S2. Spec: buildPlan.md section 8.8. */
export default async function MyFactsPage() {
  const { user } = await requireRole("STUDENT");

  return (
    <>
      <PageHeader title="My facts" summary="Companies ask for these. Prism uses them to check whether you can apply." />
      <FactsForm profile={await getProfile(user.id)} />
    </>
  );
}
