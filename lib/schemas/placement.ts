import { z } from "zod";

/** Placed: accepted an offer, here or elsewhere. In process: sent to a company that has not said no. */
export const PLACEMENT_STATUSES = ["PLACED", "IN_PROCESS", "NOT_PLACED"] as const;
export type PlacementStatus = (typeof PLACEMENT_STATUSES)[number];

/**
 * A job found outside Prism, in `placements`. An offer accepted here stays only in the outcomes of its
 * job, so the two can't disagree (D127).
 */
export const placementSchema = z.object({
  _id: z.string(),
  studentId: z.string(),
  company: z.string(),
  role: z.string(),
  /** Lakh rupees a year. Null when the student did not say. */
  lakhs: z.number().nullable(),
  placedOn: z.date(),
  setBy: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
});
export type Placement = z.infer<typeof placementSchema>;

const MAX_LAKHS = 1000;
const name = (missing: string) => z.string(missing).trim().min(1, missing).max(100, "Use at most 100 characters.");

/** In lakh a year. */
export const packageSchema = z.number("Enter a number, such as 8.5.").positive("Enter a number above 0.").max(MAX_LAKHS, `Enter ${MAX_LAKHS} or less, in lakh a year.`).nullable();

export const placementInputSchema = z.object({
  company: name("Enter the company."),
  role: name("Enter the role."),
  lakhs: packageSchema.default(null),
  on: z.iso.date("Choose the day."),
});
export type PlacementInput = z.infer<typeof placementInputSchema>;
