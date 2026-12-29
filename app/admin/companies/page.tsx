import type { Metadata } from "next";
import { AddCompanyForm } from "@/app/admin/companies/_components/AddCompanyForm";
import { CompanyList } from "@/app/admin/companies/_components/CompanyList";
import { PageHeader } from "@/components/layout/PageHeader";
import { ButtonLink } from "@/components/ui/Button";
import { requireRole } from "@/lib/auth/guard";
import { listCompanies } from "@/lib/services/companyService";

export const metadata: Metadata = { title: "Companies" };
// A visit may restart the job runner, which works after the page is sent (lib/jobs/enqueue.ts).
export const maxDuration = 300;

/** O1. `?add=` opens the form. Spec: buildPlan.md section 8. */
export default async function CompaniesPage({ searchParams }: PageProps<"/admin/companies">) {
  await requireRole("ADMIN");
  const companies = await listCompanies();
  const isAdding = (await searchParams).add !== undefined;

  if (companies.length === 0) {
    return (
      <>
        <PageHeader title="Companies" summary="No companies yet. Add the first one, then upload its job description." />
        <AddCompanyForm />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={
          <>
            Companies <span className="text-soft">{companies.length}</span>
          </>
        }
        actions={
          !isAdding && (
            <ButtonLink look="main" href="/admin/companies?add=">
              Add company
            </ButtonLink>
          )
        }
      />
      {isAdding && <AddCompanyForm canCancel />}
      <CompanyList companies={companies} now={new Date()} />
    </>
  );
}
