import type { CompanyRow } from "@/lib/services/companyService";

export type SortKey = "name" | "jobs" | "openJobs" | "sent" | "offers" | "daysToShortlist" | "lastActivityAt";
export type Filter = "ALL" | "OPEN" | "QUIET";

export interface View {
  search: string;
  filter: Filter;
  sortBy: SortKey;
  isReversed: boolean;
}

const QUIET_MS = 30 * 24 * 3600 * 1000;

/** What people want first: names from A, but the largest number and the latest date. */
const ORDER: Record<SortKey, (a: CompanyRow, b: CompanyRow) => number> = {
  name: (a, b) => a.name.localeCompare(b.name),
  jobs: (a, b) => b.jobs - a.jobs,
  openJobs: (a, b) => b.openJobs - a.openJobs,
  sent: (a, b) => b.sent - a.sent,
  offers: (a, b) => b.offers - a.offers,
  // Slowest first. A company without a sent list has no number, so it counts as the smallest.
  daysToShortlist: (a, b) => (b.daysToShortlist ?? -1) - (a.daysToShortlist ?? -1),
  lastActivityAt: (a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime(),
};

const PASSES: Record<Filter, (company: CompanyRow, now: Date) => boolean> = {
  ALL: () => true,
  OPEN: ({ openJobs }) => openJobs > 0,
  QUIET: ({ lastActivityAt }, now) => now.getTime() - lastActivityAt.getTime() >= QUIET_MS,
};

export function findCompanies(companies: CompanyRow[], { search, filter, sortBy, isReversed }: View, now: Date): CompanyRow[] {
  const wanted = search.trim().toLowerCase();
  const direction = isReversed ? -1 : 1;
  return companies
    .filter((company) => PASSES[filter](company, now) && company.name.toLowerCase().includes(wanted))
    .toSorted((a, b) => direction * ORDER[sortBy](a, b));
}
