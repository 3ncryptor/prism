import { insightFilterSchema, type InsightFilter } from "@/lib/schemas/insights";

type Params = Record<string, string | string[] | undefined>;

/** An address changed by hand may hold nonsense. Everyone is more use than an error. */
export function readFilter(params: Params): InsightFilter {
  const parsed = insightFilterSchema.safeParse(params);
  return parsed.success ? parsed.data : {};
}

/** An address of the Dashboard, with the filter that is in use. */
export function withFilter(path: string, filter: InsightFilter, more: Record<string, string | undefined> = {}): string {
  const used = Object.entries({ ...filter, ...more }).filter(([, value]) => value !== undefined && value !== "");
  const query = new URLSearchParams(used.map(([name, value]) => [name, String(value)])).toString();
  return query ? `${path}?${query}` : path;
}

/** A goal is for the whole season, so it says nothing about a part of it. */
export const isWholeSeason = ({ branch, role, company, from, to }: InsightFilter): boolean => !(branch || role || company || from || to);
