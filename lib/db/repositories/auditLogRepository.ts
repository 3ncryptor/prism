import { randomUUID } from "node:crypto";
import type { Collection } from "mongodb";
import { getDb } from "@/lib/db/client";

/** Later features add their own actions here: approvals, runs, publishing, exports, file access, settings. */
export type AuditAction =
  | "SIGN_IN_FAILED"
  | "PASSWORD_RESET"
  | "PASSWORD_CHANGED"
  | "OFFICER_CREATED"
  | "ACCOUNT_DELETED"
  | "COMPANY_CREATED"
  | "COMPANY_EDITED"
  | "JOB_CREATED"
  | "CHECKLIST_EDITED"
  | "CHECKLIST_APPROVED"
  | "RUN_STARTED"
  | "JOB_OPENED"
  | "JOB_CLOSED"
  | "STUDENTS_EXPORTED"
  | "SKILLS_CHANGED"
  | "OFFICER_INVITED"
  | "RUN_PUBLISHED"
  | "RUN_HIDDEN"
  /** Later results joined a run. The target is the run. */
  | "RESULTS_ACCEPTED"
  | "RESULT_SETTLED"
  | "RESULT_UNSETTLED"
  | "RESUME_OPENED"
  | "SHORTLIST_ADDED"
  /** Added against Prism's group, with a reason. */
  | "SHORTLIST_OVERRIDDEN"
  | "SHORTLIST_EDITED"
  | "SHORTLIST_REMOVED"
  | "SHORTLIST_EXPORTED";

/** IDs only. Never put an email, name, token or request body in an entry (buildPlan.md section 24.5). */
export interface AuditEntry {
  action: AuditAction;
  /** Who did it. Null when nobody was signed in. */
  actorId: string | null;
  /** The record it was done to. Null when there is none, such as a sign-in with an unknown email. */
  targetId: string | null;
}

export interface AuditLogDocument extends AuditEntry {
  _id: string;
  createdAt: Date;
}

export class AuditLogRepository {
  constructor(private readonly getCollection: () => Promise<Collection<AuditLogDocument>>) {}

  async add({ action, actorId, targetId }: AuditEntry): Promise<void> {
    const collection = await this.getCollection();
    await collection.insertOne({ _id: randomUUID(), action, actorId, targetId, createdAt: new Date() });
  }

  /** When something was first done to each record, by its ID. */
  async findFirst(action: AuditAction): Promise<Map<string, Date>> {
    const found = await (await this.getCollection())
      .aggregate<{ _id: string | null; at: Date }>([{ $match: { action } }, { $group: { _id: "$targetId", at: { $min: "$createdAt" } } }])
      .toArray();
    return new Map(found.flatMap(({ _id, at }) => (_id ? [[_id, at] as const] : [])));
  }
}

async function defaultCollection(): Promise<Collection<AuditLogDocument>> {
  const db = await getDb();
  return db.collection<AuditLogDocument>("auditLogs");
}

export const auditLogRepository = new AuditLogRepository(defaultCollection);
