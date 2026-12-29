import { findCompanies, type View } from "@/app/admin/companies/_components/findCompanies";
import type { CompanyRow } from "@/lib/services/companyService";

const NOW = new Date("2028-03-31T00:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 3600 * 1000);
const row = (name: string, jobs: number, openJobs: number, days: number): CompanyRow => ({
  id: name, name, jobs, openJobs, drafting: 0, toApprove: 0, failed: 0, sent: 0, offers: 0, daysToShortlist: null, lastActivityAt: daysAgo(days),
});
const COMPANIES = [row("Orbit", 2, 1, 4), row("Acme", 3, 0, 30), row("Lumen", 1, 1, 0)];
const VIEW: View = { search: "", filter: "ALL", sortBy: "lastActivityAt", isReversed: false };
const names = (change: Partial<View>) => findCompanies(COMPANIES, { ...VIEW, ...change }, NOW).map(({ name }) => name);

describe("findCompanies", () => {
  it.each<[Partial<View>, string[]]>([
    [{}, ["Lumen", "Orbit", "Acme"]],
    [{ isReversed: true }, ["Acme", "Orbit", "Lumen"]],
    [{ sortBy: "name" }, ["Acme", "Lumen", "Orbit"]],
    [{ sortBy: "jobs" }, ["Acme", "Orbit", "Lumen"]],
    [{ filter: "OPEN" }, ["Lumen", "Orbit"]],
    [{ filter: "QUIET" }, ["Acme"]],
    [{ search: " OR" }, ["Orbit"]],
    [{ search: "acme", filter: "OPEN" }, []],
  ])("with %j shows %j", (change, expected) => {
    expect(names(change)).toEqual(expected);
  });
});
