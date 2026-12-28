import CompaniesPage from "@/app/admin/companies/page";

// Feature 4.10 replaces the company list here with screen O0, Today. Spec: buildPlan.md section 8.
export const metadata = { title: "Companies" };
// As on the company list: a visit may restart the job runner.
export const maxDuration = 300;

export default CompaniesPage;
