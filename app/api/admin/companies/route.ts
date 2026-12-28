import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { companyInputSchema } from "@/lib/schemas/company";
import { createCompany, listCompanies } from "@/lib/services/companyService";

// A visit may restart the job runner, which works after the response is sent.
export const maxDuration = 300;

export const GET = officerRoute(async () => ok({ companies: await listCompanies() }));

export const POST = officerRoute(async ({ request, user }) => {
  const { name } = await readJson(request, companyInputSchema);
  return ok({ company: await createCompany(name, user.id) }, 201);
});
