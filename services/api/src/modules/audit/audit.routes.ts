import { Router } from 'express';
import {
  financialAuditDashboardQuerySchema,
  financialAuditExportQuerySchema,
  financialAuditIdParamSchema,
  financialAuditQuerySchema,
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

// All audit endpoints require an authenticated, active account
router.use(authenticate, requireActiveUser);

// Security Audit Logs (ADMIN-only via 'audit:read')
router.get(
  '/security/summary',
  enforcePermissions('audit:read'),
  validateRequest({ query: securityAuditSummaryQuerySchema }),
  auditController.getSecuritySummary,
);

router.get(
  '/security/export',
  enforcePermissions('audit:read'),
  validateRequest({ query: securityAuditExportQuerySchema }),
  auditController.exportSecurityLogsCsv,
);

router.get(
  '/security',
  enforcePermissions('audit:read'),
  validateRequest({ query: securityAuditQuerySchema }),
  auditController.listSecurityLogs,
);

router.get(
  '/security/:id',
  enforcePermissions('audit:read'),
  validateRequest({ params: securityAuditIdParamSchema }),
  auditController.getSecurityLogById,
);

// Financial Audit Trail (ADMIN-only via 'finance:audit:read')
router.get(
  '/financial/dashboard',
  enforcePermissions('finance:audit:read'),
  validateRequest({ query: financialAuditDashboardQuerySchema }),
  auditController.getFinancialDashboard,
);

router.get(
  '/financial/export',
  enforcePermissions('finance:audit:read'),
  validateRequest({ query: financialAuditExportQuerySchema }),
  auditController.exportFinancialLogsCsv,
);

router.get(
  '/financial',
  enforcePermissions('finance:audit:read'),
  validateRequest({ query: financialAuditQuerySchema }),
  auditController.listFinancialLogs,
);

router.get(
  '/financial/:id',
  enforcePermissions('finance:audit:read'),
  validateRequest({ params: financialAuditIdParamSchema }),
  auditController.getFinancialLogById,
);

export const auditRoutes = router;
