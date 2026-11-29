import type { AuditAction } from '@autodesk/shared-types';
import { AuditLog } from '../models/auditLog.model.js';
import { logger } from '../utils/logger.js';

export interface AuditRecordOptions {
  action: AuditAction;
  performedByUserId: string;
  targetEntity: string;
  targetEntityId: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}

export class AuditService {
  public static async record(options: AuditRecordOptions): Promise<void> {
    try {
      await AuditLog.create({
        action: options.action,
        performedByUserId: options.performedByUserId,
        targetEntity: options.targetEntity,
        targetEntityId: options.targetEntityId,
        ipAddress: options.ipAddress,
        userAgent: options.userAgent,
        metadata: options.metadata,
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
