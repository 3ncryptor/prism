import type { Group } from "@/lib/schemas/run";

export function resultsUrl(jobId: string, group: Group, studentId?: string | null): string {
  const query = new URLSearchParams({ group, ...(studentId && { student: studentId }) });
  return `/admin/jobs/${jobId}/results?${query}`;
}
