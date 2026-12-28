import type { StudentFilter } from "@/lib/schemas/studentList";

/** The filter as an address, without what is not used. */
export function toQuery(filter: Partial<StudentFilter>): string {
  const used = Object.entries(filter).filter(([name, value]) => value !== undefined && value !== "" && !(name === "view" && value === "ALL"));
  return new URLSearchParams(used.map(([name, value]) => [name, String(value)])).toString();
}
