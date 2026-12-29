import type { ClientSession, Collection, Db } from "mongodb";
import { getDb } from "@/lib/db/client";
import { announcementSchema, type Announcement } from "@/lib/schemas/announcement";

export class AnnouncementRepository {
  constructor(private readonly getDatabase: () => Promise<Db>) {}

  private async getCollection(): Promise<Collection<Announcement>> {
    return (await this.getDatabase()).collection<Announcement>("announcements");
  }

  /** Those of runs that students can see now, the newest first. */
  async listShown(): Promise<Announcement[]> {
    const runs = await (
      await this.getDatabase()
    )
      .collection<{ _id: string; isPublished: boolean }>("runs")
      .find({ isPublished: true }, { projection: { _id: 1 } })
      .toArray();
    const found = await (
      await this.getCollection()
    )
      .find({ _id: { $in: runs.map(({ _id }) => _id) } })
      .sort({ publishedAt: -1, _id: 1 })
      .toArray();
    return found.map((announcement) => announcementSchema.parse(announcement));
  }

  async find(runId: string): Promise<Announcement | null> {
    const found = await (await this.getCollection()).findOne({ _id: runId });
    return found && announcementSchema.parse(found);
  }

  /** The day stays the first one, so that students are never told twice. */
  async publish({ _id, showNames, studentIds, ...first }: Announcement, session: ClientSession): Promise<void> {
    await (await this.getCollection()).updateOne({ _id }, { $set: { showNames, studentIds }, $setOnInsert: first }, { upsert: true, session });
  }

  async update(runId: string, changes: Partial<Pick<Announcement, "showNames" | "studentIds">>): Promise<boolean> {
    const { matchedCount } = await (await this.getCollection()).updateOne({ _id: runId }, { $set: changes });
    return matchedCount > 0;
  }

  /** For deleting an account. */
  async removeStudent(studentId: string): Promise<void> {
    await (await this.getCollection()).updateMany({ studentIds: studentId }, { $pull: { studentIds: studentId } });
  }
}

export const announcementRepository = new AnnouncementRepository(getDb);
