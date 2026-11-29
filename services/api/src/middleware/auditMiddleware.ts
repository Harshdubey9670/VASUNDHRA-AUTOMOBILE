import type { Request, Response, NextFunction } from 'express';
import type { AuditAction } from '@autodesk/shared-types';
import { logger } from '../utils/logger.js';

export function recordAuditLog(action: AuditAction, entity: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    // Intercept finish to record action on success
    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 400) {
        logger.info(`[AUDIT_LOG] Action: ${action} on Entity: ${entity}`, {
          audit: {
            action,
            entity,
            userId: req.user?.id || 'anonymous',
            ip: req.ip || req.socket.remoteAddress,
            userAgent: req.get('user-agent'),
            timestamp: new Date().toISOString(),
          },
        });
      }
    });

    next();
  };
}
