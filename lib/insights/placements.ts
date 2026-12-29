import { peopleIn, type People } from "@/lib/insights/share";
import { countedStudents, type SeasonRecords } from "@/lib/insights/records";
import { hasReached } from "@/lib/schemas/shortlist";

/** The charts of the first dashboard page: where everyone is, for how much, and who hired. */
export interface PlacementFigures {
  /** Each counted student once. The same rule as `STATUS` in studentListRepository.ts. */
  standing: { placed: People; inProcess: People; notPlaced: People };
  packages: {
    /** Lakh a year, from `from` up to `to`. The last one has no end. */
    bins: ({ from: number; to: number | null } & People)[];
    median: number | null;
    /** Placed, without a package on record. */
    unknown: People;
  };
  byCgpa: { bins: ({ from: number | null; to: number | null } & People & { placed: People })[]; unknown: People };
  /** Accepted offers. The most first. */
  hires: ({ company: string } & People)[];
}

interface Job {
  studentId: string;
  company: string;
  lakhs: number | null;
}

const PACKAGE_STEP = 3;
const MOST_PACKAGE_BINS = 8;
const CGPA_STARTS = [6, 6.5, 7, 7.5, 8, 8.5, 9];

export function countPlacements(records: SeasonRecords): PlacementFigures {
  const students = countedStudents(records);
  const jobs = findJobs(records);
  const placed = new Set(jobs.map(({ studentId }) => studentId));
  const busy = new Set(records.entries.filter((entry) => hasReached(entry, "SENT") && !entry.stoppedBy).map(({ studentId }) => studentId));
  const idsOf = (matches: (id: string) => boolean) => peopleIn(students.filter(({ id }) => matches(id)).map(({ id }) => id));
  return {
    standing: {
      placed: idsOf((id) => placed.has(id)),
      inProcess: idsOf((id) => !placed.has(id) && busy.has(id)),
      notPlaced: idsOf((id) => !placed.has(id) && !busy.has(id)),
    },
    packages: countPackages(jobs),
    byCgpa: countByCgpa(students, placed),
    hires: [...Map.groupBy(jobs, ({ company }) => company)]
      .map(([company, all]) => ({ company, ...peopleIn(all.map(({ studentId }) => studentId)) }))
      .sort((a, b) => b.count - a.count || a.company.localeCompare(b.company)),
  };
}

/** One job for each placed student. An offer accepted in Prism counts before a job found outside. */
function findJobs(records: SeasonRecords): Job[] {
  const companyOf = new Map(records.jobs.map(({ id, company }) => [id, company]));
  const accepted = records.entries
    .filter((entry) => hasReached(entry, "ACCEPTED"))
    .map(({ studentId, jobId, lakhs }) => ({ studentId, company: companyOf.get(jobId) ?? "", lakhs }));
  const outside = countedStudents(records).flatMap(({ id, foundOutside }) => (foundOutside ? [{ studentId: id, ...foundOutside }] : []));
  return [...Map.groupBy([...accepted, ...outside], ({ studentId }) => studentId).values()].map(([first]) => first);
}

function countPackages(jobs: readonly Job[]): PlacementFigures["packages"] {
  const known = jobs.flatMap(({ studentId, lakhs }) => (lakhs === null ? [] : [{ studentId, lakhs }])).sort((a, b) => a.lakhs - b.lakhs);
  const unknown = peopleIn(jobs.filter(({ lakhs }) => lakhs === null).map(({ studentId }) => studentId));
  if (known.length === 0) return { bins: [], median: null, unknown };
  const binOf = (lakhs: number) => Math.floor(lakhs / PACKAGE_STEP);
  const first = binOf(known[0].lakhs);
  const last = Math.min(binOf(known[known.length - 1].lakhs), first + MOST_PACKAGE_BINS - 1);
  const bins = Array.from({ length: last - first + 1 }, (_, index) => {
    const bin = first + index;
    const inside = known.filter(({ lakhs }) => Math.min(binOf(lakhs), last) === bin);
    const isOpen = bin === last && binOf(known[known.length - 1].lakhs) > last;
    return { from: bin * PACKAGE_STEP, to: isOpen ? null : (bin + 1) * PACKAGE_STEP, ...peopleIn(inside.map(({ studentId }) => studentId)) };
  });
  return { bins, median: medianOf(known.map(({ lakhs }) => lakhs)), unknown };
}

/** Of numbers in order. */
function medianOf(sorted: readonly number[]): number {
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function countByCgpa(students: SeasonRecords["students"], placed: ReadonlySet<string>): PlacementFigures["byCgpa"] {
  const bandOf = (cgpa: number) => CGPA_STARTS.filter((start) => cgpa >= start).length;
  const known = students.filter(({ cgpa }) => cgpa !== null);
  const bins = Array.from({ length: CGPA_STARTS.length + 1 }, (_, band) => {
    const ids = known.filter(({ cgpa }) => bandOf(cgpa ?? 0) === band).map(({ id }) => id);
    return { from: CGPA_STARTS[band - 1] ?? null, to: CGPA_STARTS[band] ?? null, ...peopleIn(ids), placed: peopleIn(ids.filter((id) => placed.has(id))) };
  });
  return { bins, unknown: peopleIn(students.filter(({ cgpa }) => cgpa === null).map(({ id }) => id)) };
}
