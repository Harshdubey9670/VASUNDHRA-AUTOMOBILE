import { Router } from 'express';
import { FinanceController } from './finance.controller.js';
import {
  authenticate,
  requireActiveUser,
  enforcePermissions,
} from '../../middleware/authMiddleware.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { csrfProtection } from '../../middleware/csrfProtection.js';
import {
  financingPlanCreateSchema,
  financingPlanRestructureSchema,
  financingPlanQuerySchema,
  installmentQuerySchema,
  installmentWaiveSchema,
  paymentCreateSchema,
  paymentQuerySchema,
  paymentReverseSchema,
  reportQuerySchema,
} from '@autodesk/validation';

// Common authentication guard for all finance endpoints
const authGuard = [authenticate, requireActiveUser];

// ========================
// 1. Financing Plans Router
// ========================
export const financingRouter = Router();

financingRouter.use(...authGuard);

financingRouter.get(
  '/',
  enforcePermissions('financing:read'),
  validateRequest({ query: financingPlanQuerySchema }),
  FinanceController.getPlans,
);

financingRouter.post(
  '/',
  enforcePermissions('financing:create'),
  csrfProtection,
  validateRequest({ body: financingPlanCreateSchema }),
  FinanceController.createPlan,
);

financingRouter.get('/:id', enforcePermissions('financing:read'), FinanceController.getPlanById);

financingRouter.patch(
  '/:id/activate',
  enforcePermissions('financing:activate'),
  csrfProtection,
  FinanceController.activatePlan,
);

financingRouter.get(
  '/:id/installments',
  enforcePermissions('financing:read'),
  FinanceController.getPlanInstallments,
);

financingRouter.post(
  '/:id/restructure',
  enforcePermissions('financing:restructure'),
  csrfProtection,
  validateRequest({ body: financingPlanRestructureSchema }),
  FinanceController.restructurePlan,
);

// ========================
// 2. Installments Router
// ========================
export const installmentsRouter = Router();

installmentsRouter.use(...authGuard);

installmentsRouter.get(
  '/',
  enforcePermissions('installments:read'),
  validateRequest({ query: installmentQuerySchema }),
  FinanceController.getInstallments,
);

installmentsRouter.get(
  '/overdue',
  enforcePermissions('installments:read'),
  validateRequest({ query: installmentQuerySchema }),
  FinanceController.getOverdueInstallments,
);

installmentsRouter.patch(
  '/:id/waive',
  enforcePermissions('installments:waive'),
  csrfProtection,
  validateRequest({ body: installmentWaiveSchema }),
  FinanceController.waiveInstallment,
);

// ========================
// 3. Payments Router
// ========================
export const paymentsRouter = Router();

paymentsRouter.use(...authGuard);

paymentsRouter.get(
  '/',
  enforcePermissions('payments:read'),
  validateRequest({ query: paymentQuerySchema }),
  FinanceController.getPayments,
);

paymentsRouter.post(
  '/',
  enforcePermissions('payments:collect'),
  csrfProtection,
  validateRequest({ body: paymentCreateSchema }),
  FinanceController.collectPayment,
);

paymentsRouter.get('/:id', enforcePermissions('payments:read'), FinanceController.getPaymentById);

paymentsRouter.post(
  '/:id/reverse',
  enforcePermissions('payments:reverse'),
  csrfProtection,
  validateRequest({ body: paymentReverseSchema }),
  FinanceController.reversePayment,
);

paymentsRouter.get(
  '/:id/receipt/download',
  enforcePermissions('payments:receipt:download'),
  FinanceController.downloadReceipt,
);

paymentsRouter.get(
  '/customer/:customerId',
  enforcePermissions('payments:read'),
  FinanceController.getCustomerPayments,
);

// ========================
// 4. Financial Dashboard & Reports Router
// ========================
export const financeRouter = Router();

financeRouter.use(...authGuard);

financeRouter.get(
  '/dashboard',
  enforcePermissions('finance:reports'),
  FinanceController.getDashboard,
);

financeRouter.get(
  '/reports',
  enforcePermissions('finance:reports'),
  FinanceController.getDashboard,
);

financeRouter.get(
  '/daily-collections',
  enforcePermissions('finance:reports'),
  FinanceController.getDailyCollections,
);

financeRouter.get(
  '/daily-collections/export',
  enforcePermissions('finance:reports'),
  FinanceController.exportDailyCollectionsCsv,
);

financeRouter.get(
  '/overdue-report',
  enforcePermissions('finance:reports'),
  FinanceController.getOverdueReport,
);

financeRouter.get(
  '/overdue-report/export',
  enforcePermissions('finance:reports'),
  FinanceController.exportOverdueReportCsv,
);

financeRouter.get(
  '/reports/customers',
  enforcePermissions('finance:reports', 'customers:read'),
  validateRequest({ query: reportQuerySchema }),
  FinanceController.getCustomerListReport,
);

financeRouter.get(
  '/reports/customers/export',
  enforcePermissions('finance:reports', 'customers:read'),
  validateRequest({ query: reportQuerySchema }),
  FinanceController.exportCustomerListCsv,
);

financeRouter.get(
  '/reports/sales-register',
  enforcePermissions('finance:reports', 'sales:read'),
  validateRequest({ query: reportQuerySchema }),
  FinanceController.getSalesRegisterReport,
);

financeRouter.get(
  '/reports/sales-register/export',
  enforcePermissions('finance:reports', 'sales:read'),
  validateRequest({ query: reportQuerySchema }),
  FinanceController.exportSalesRegisterCsv,
);

financeRouter.get(
  '/reports/payment-register',
  enforcePermissions('finance:reports', 'payments:read'),
  validateRequest({ query: reportQuerySchema }),
  FinanceController.getPaymentRegisterReport,
);

financeRouter.get(
  '/reports/payment-register/export',
  enforcePermissions('finance:reports', 'payments:read'),
  validateRequest({ query: reportQuerySchema }),
  FinanceController.exportPaymentRegisterCsv,
);

financeRouter.get(
  '/reports/customer-outstanding',
  enforcePermissions('finance:reports', 'customers:read'),
  validateRequest({ query: reportQuerySchema }),
  FinanceController.getCustomerOutstandingReport,
);

financeRouter.get(
  '/reports/customer-outstanding/export',
  enforcePermissions('finance:reports', 'customers:read'),
  validateRequest({ query: reportQuerySchema }),
  FinanceController.exportCustomerOutstandingCsv,
);

financeRouter.post(
  '/scheduler/overdue-check',
  enforcePermissions('finance:adjust'),
  csrfProtection,
  FinanceController.triggerOverdueCheck,
);
