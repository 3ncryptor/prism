import { z } from "zod";

/**
 * What all students were told when a run was published, in `announcements`. Its ID is the run's, so a
 * result is announced once, however often it is hidden and shown again. The list is kept as it was at
 * that moment: a student who is added later is not on it until someone says so.
 */
export const announcementSchema = z.object({
  _id: z.string(),
  jobId: z.string(),
  studentIds: z.array(z.string()),
  /** Other students see the names and branches on the list. */
  showNames: z.boolean(),
  publishedAt: z.date(),
});
export type Announcement = z.infer<typeof announcementSchema>;

export const announcementInputSchema = z
  .object({ showNames: z.boolean().optional(), updateList: z.literal(true).optional() })
  .refine((input) => Object.keys(input).length > 0, "Say what should change.");
export type AnnouncementInput = z.infer<typeof announcementInputSchema>;
