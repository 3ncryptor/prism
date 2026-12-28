import { randomUUID } from "node:crypto";
import type { Collection } from "mongodb";
import { getDb } from "@/lib/db/client";
import { officerInviteSchema, type OfficerInvite } from "@/lib/schemas/officerInvite";

export class OfficerInviteRepository {
  constructor(private readonly getCollection: () => Promise<Collection<OfficerInvite>>) {}

  /** One invitation per email: a new one takes the place of the earlier one, whose link then stops working. */
  async replace(input: Pick<OfficerInvite, "email" | "tokenHash" | "invitedBy" | "expiresAt">): Promise<OfficerInvite> {
    const { email, ...values } = input;
    const invite = await (await this.getCollection()).findOneAndUpdate(
      { email },
      { $set: { ...values, createdAt: new Date() }, $setOnInsert: { _id: randomUUID() } },
      { upsert: true, returnDocument: "after" },
    );
    return officerInviteSchema.parse(invite);
  }

  /** Newest first, without the ones that ran out. */
  async listOpen(now: Date = new Date()): Promise<OfficerInvite[]> {
    const invites = await (await this.getCollection()).find({ expiresAt: { $gt: now } }).sort({ createdAt: -1 }).toArray();
    return invites.map((invite) => officerInviteSchema.parse(invite));
  }

  /** Reads and removes it in one step, so two clicks on one link can't make two accounts. */
  async take(tokenHash: string, now: Date = new Date()): Promise<OfficerInvite | null> {
    const invite = await (await this.getCollection()).findOneAndDelete({ tokenHash, expiresAt: { $gt: now } });
    return invite ? officerInviteSchema.parse(invite) : null;
  }

  /** Only this very invitation, not a newer one for the same email. */
  async remove({ _id, tokenHash }: Pick<OfficerInvite, "_id" | "tokenHash">): Promise<void> {
    await (await this.getCollection()).deleteOne({ _id, tokenHash });
  }
}

export const officerInviteRepository = new OfficerInviteRepository(async () =>
  (await getDb()).collection<OfficerInvite>("officerInvites"),
);
