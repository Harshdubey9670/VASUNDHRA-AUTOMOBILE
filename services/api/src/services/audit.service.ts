import type { AuditAction, AuditResultStatus } from '@autodesk/shared-types';
import { AuditLog } from '../models/auditLog.model.js';
import { logger, sanitizeLogData } from '../utils/logger.js';

export interface AuditRecordOptions {
  action: AuditAction;
  status?: AuditResultStatus;
  performedByUserId: string;
  targetEntity: string;
  targetEntityId: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}

const FAILURE_ACTIONS = new Set<AuditAction>(['AUTH_LOGIN_FAILURE', 'AUTH_REFRESH_TOKEN_REUSE']);

const AUDIT_ONLY_REDACTED_KEYS = [/storagekey/i];

export function sanitizeAuditMetadata(
  metadata?: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (!metadata) return undefined;
  const base = sanitizeLogData(metadata) as Record<string, unknown>;
  const scrubbed: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(base)) {
    if (AUDIT_ONLY_REDACTED_KEYS.some((p) => p.test(key))) {
      scrubbed[key] = '[REDACTED]';
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
      scrubbed[key] = sanitizeAuditMetadata(val as Record<string, unknown>);
    } else {
      scrubbed[key] = val;
    }
  }
  return scrubbed;
}

export class AuditService {
  public static async record(options: AuditRecordOptions): Promise<void> {
    try {
      const derivedStatus: AuditResultStatus =
        options.status ??
        (FAILURE_ACTIONS.has(options.action) || options.metadata?.success === false
          ? 'FAILURE'
          : 'SUCCESS');

      const sanitizedMetadata = sanitizeAuditMetadata(options.metadata);

      await AuditLog.create({
        action: options.action,
        status: derivedStatus,
        performedByUserId: options.performedByUserId,
        targetEntity: options.targetEntity,
        targetEntityId: options.targetEntityId,
        ipAddress: options.ipAddress,
        userAgent: options.userAgent,
        metadata: sanitizedMetadata,
        timestamp: new Date(),
      });

      logger.info(
        `[AUDIT_EVENT] ${options.action} on ${options.targetEntity}:${options.targetEntityId}`,
        {
          action: options.action,
          userId: options.performedByUserId,
          entity: options.targetEntity,
        },
      );
    } catch (error) {
      // Never let an audit logging failure crash the primary operation, but log error
      logger.error('Failed to persist audit log entry', {
        action: options.action,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
