import { z } from "zod";

/** What the placement team wants the four main numbers to be. Null: no goal. */
const goal = (max: number, tooMuch: string) => z.number("Enter a number.").positive("Enter a number above 0.").max(max, tooMuch).nullable();

export const goalsSchema = z.object({
  /** Percent of the students counted. At least this. */
  placed: goal(100, "Enter 100 or less."),
  /** At most this many students. */
  neverShortlisted: goal(100_000, "This number is too large."),
  /** At most this many days. */
  daysToShortlist: goal(365, "Enter 365 or less."),
  /** At least this. */
  offersPer10Sent: goal(10, "Enter 10 or less."),
});
export type Goals = z.infer<typeof goalsSchema>;

export const NO_GOALS: Goals = { placed: null, neverShortlisted: null, daysToShortlist: null, offersPer10Sent: null };
