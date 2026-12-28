import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { companyNotesSchema } from "@/lib/schemas/company";
import { getCompany, saveCompanyNotes } from "@/lib/services/companyService";

// A visit may restart the job runner, which works after the response is sent.
export const maxDuration = 300;

type Params = { id: string };

export const GET = officerRoute<Params>(async ({ params }) => ok(await getCompany(params.id)));

export const PATCH = officerRoute<Params>(async ({ request, params, user }) => {
  const { notes } = await readJson(request, companyNotesSchema);
  return ok({ company: await saveCompanyNotes(params.id, notes, user.id) });
});
