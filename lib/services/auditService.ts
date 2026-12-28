import { auditLogRepository, type AuditEntry } from "@/lib/db/repositories/auditLogRepository";
import { logger } from "@/lib/logger";

/** Saves an audit entry. A failed save is logged and doesn't undo the action it describes. */
export async function recordAudit(entry: AuditEntry): Promise<void> {
  try {
    await auditLogRepository.add(entry);
  } catch (error) {
    logger.error({ err: error, action: entry.action, targetId: entry.targetId }, "Audit entry could not be saved");
  }
}
