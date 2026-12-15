import { Router } from 'express';
import {
  securityAuditExportQuerySchema,
  securityAuditIdParamSchema,
  securityAuditQuerySchema,
  securityAuditSummaryQuerySchema,
} from '@autodesk/validation';
import {
  authenticate,
  enforcePermissions,
  requireActiveUser,
} from '../../middleware/authMiddleware.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { auditController } from './audit.controller.js';

const router = Router();

// All security audit endpoints are strictly ADMIN-only via centralized 'audit:read' permission
router.use(authenticate, requireActiveUser, enforcePermissions('audit:read'));

router.get(
  '/security/summary',
  validateRequest({ query: securityAuditSummaryQuerySchema }),
  auditController.getSecuritySummary,
);

router.get(
  '/security/export',
  validateRequest({ query: securityAuditExportQuerySchema }),
  auditController.exportSecurityLogsCsv,
);

router.get(
  '/security',
  validateRequest({ query: securityAuditQuerySchema }),
  auditController.listSecurityLogs,
);

router.get(
  '/security/:id',
  validateRequest({ params: securityAuditIdParamSchema }),
  auditController.getSecurityLogById,
);

export const auditRoutes = router;
