import { toShortlistCsv } from "@/lib/export/shortlistCsv";
import { ApiError } from "@/lib/http/errors";
import { recordAudit } from "@/lib/services/auditService";
import { getJob } from "@/lib/services/jobService";
import { getShortlist, type ShortlistRow } from "@/lib/services/shortlistService";

/** Records that the list leaves Prism, and gives its rows as they are now. */
export async function exportShortlist(jobId: string, officerId: string): Promise<{ fileName: string; csv: string; rows: ShortlistRow[] }> {
  const { job, company } = await getJob(jobId);
  const { rows } = await getShortlist(jobId);
  if (rows.length === 0) throw new ApiError("CONFLICT", "No one is on this shortlist yet.");
  await recordAudit({ action: "SHORTLIST_EXPORTED", actorId: officerId, targetId: jobId });
  return { fileName: `${toFileName(`${company.name} ${job.title}`)}-shortlist.csv`, csv: toShortlistCsv(rows), rows };
}

const MAX_FILE_NAME = 80;

/** Letters, digits and dashes only, because the name goes into a header. */
export function toFileName(text: string): string {
  const plain = text.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").slice(0, MAX_FILE_NAME);
  return plain.replace(/^-+|-+$/g, "") || "job";
}
