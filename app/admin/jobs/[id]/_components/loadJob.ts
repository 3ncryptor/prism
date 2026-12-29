import { notFound } from "next/navigation";
import { getJob, JobNotFoundError } from "@/lib/services/jobService";

/** The job of a page, or the "not found" page. */
export async function loadJob(id: string): ReturnType<typeof getJob> {
  try {
    return await getJob(id);
  } catch (error) {
    if (error instanceof JobNotFoundError) notFound();
    throw error;
  }
}
