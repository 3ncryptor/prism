import type { Metadata } from "next";
import { ResultCard } from "@/app/student/results/_components/ResultCard";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { requireRole } from "@/lib/auth/guard";
import { listOwnResults } from "@/lib/services/studentResultService";

export const metadata: Metadata = { title: "My results" };

/** S3. Only what an officer has published. Spec: buildPlan.md section 8.8. */
export default async function MyResultsPage() {
  const { user } = await requireRole("STUDENT");
  const results = await listOwnResults(user.id);

  return (
    <>
      <PageHeader title="My results" />
      {results.length === 0 ? (
        <EmptyState title="Nothing published yet">Your resumes are checked for every open job automatically.</EmptyState>
      ) : (
        results.map((result) => <ResultCard key={result.jobId} result={result} />)
      )}
    </>
  );
}
