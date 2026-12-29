/** The server may run anywhere, so times are always written for the college. */
const CAMPUS = "Asia/Kolkata";
const dayOf = new Intl.DateTimeFormat("en-CA", { timeZone: CAMPUS });
const time = new Intl.DateTimeFormat("en-IN", { timeZone: CAMPUS, hour: "numeric", minute: "2-digit" });
const date = new Intl.DateTimeFormat("en-IN", { timeZone: CAMPUS, day: "numeric", month: "long" });

/** "5:30 am", or "5:30 am on 30 December" when that is not today. */
export function campusTime(moment: Date, now: Date = new Date()): string {
  const isToday = dayOf.format(moment) === dayOf.format(now);
  return isToday ? time.format(moment) : `${time.format(moment)} on ${date.format(moment)}`;
}

/** "29 December 2026" */
export const campusDate = (moment: Date): string =>
  new Intl.DateTimeFormat("en-IN", { timeZone: CAMPUS, day: "numeric", month: "long", year: "numeric" }).format(moment);

/** Midnight at the college on the first day of this month. India has one offset all year. */
export const campusMonthStart = (now: Date): Date => new Date(`${dayOf.format(now).slice(0, 7)}-01T00:00:00+05:30`);
