import { Router } from 'express';
import { SalesController } from './sales.controller.js';
import {
  authenticate,
  enforcePermissions,
  requireActiveUser,
} from '../../middleware/authMiddleware.js';
import { csrfProtection } from '../../middleware/csrfProtection.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import {
  saleCreateSchema,
  saleUpdateSchema,
  saleReserveSchema,
  saleConfirmSchema,
  saleCancelSchema,
  saleQuerySchema,
  taxRuleCreateSchema,
  taxRuleUpdateSchema,
  taxCalculationQuerySchema,
} from '@autodesk/validation';

const router = Router();

// Apply base authentication and active user checks to all sales endpoints
router.use(authenticate, requireActiveUser);

// ---------------------------------------------------------------------------
// Customer Search & Available Vehicles
// ---------------------------------------------------------------------------
router.get('/customer-search', enforcePermissions('sales:read'), SalesController.customerSearch);

router.get(
  '/available-vehicles',
  enforcePermissions('sales:read'),
  SalesController.availableVehicles,
);

// ---------------------------------------------------------------------------
// Tax Rules & Tax Calculation Engine
// ---------------------------------------------------------------------------
router.get('/tax-rules', enforcePermissions('tax-rules:read'), SalesController.listTaxRules);

router.post(
  '/tax-rules',
  csrfProtection,
  enforcePermissions('tax-rules:manage'),
  validateRequest({ body: taxRuleCreateSchema }),
  SalesController.createTaxRule,
);

router.patch(
  '/tax-rules/:id',
  csrfProtection,
  enforcePermissions('tax-rules:manage'),
  validateRequest({ body: taxRuleUpdateSchema }),
  SalesController.updateTaxRule,
);

router.post(
  '/calculate-tax',
  enforcePermissions('sales:read'),
  validateRequest({ body: taxCalculationQuerySchema }),
  SalesController.calculateTaxPreview,
);

// ---------------------------------------------------------------------------
// Dashboard & Expired Reservation Cleanup
// ---------------------------------------------------------------------------
router.get('/dashboard', enforcePermissions('sales:reports'), SalesController.getDashboard);

router.post(
  '/release-expired-reservations',
  csrfProtection,
  enforcePermissions('sales:reserve'),
  SalesController.releaseExpiredReservations,
);

// ---------------------------------------------------------------------------
// Sales Operations
// ---------------------------------------------------------------------------
router.get(
  '/',
  enforcePermissions('sales:read'),
  validateRequest({ query: saleQuerySchema }),
  SalesController.listSales,
);

router.post(
  '/',
  csrfProtection,
  enforcePermissions('sales:create'),
  validateRequest({ body: saleCreateSchema }),
  SalesController.createSale,
);

router.get('/:id', enforcePermissions('sales:read'), SalesController.getSaleById);

router.patch(
  '/:id',
  csrfProtection,
  enforcePermissions('sales:create'),
  validateRequest({ body: saleUpdateSchema }),
  SalesController.updateSale,
);

router.post(
  '/:id/reserve',
  csrfProtection,
  enforcePermissions('sales:reserve'),
  validateRequest({ body: saleReserveSchema }),
  SalesController.reserveVehicle,
);

router.post(
  '/:id/confirm',
  csrfProtection,
  enforcePermissions('sales:confirm'),
  validateRequest({ body: saleConfirmSchema }),
  SalesController.confirmSale,
);

router.post(
  '/:id/cancel',
  csrfProtection,
  enforcePermissions('sales:cancel'),
  validateRequest({ body: saleCancelSchema }),
  SalesController.cancelSale,
);

// ---------------------------------------------------------------------------
// Invoices
// ---------------------------------------------------------------------------
router.get('/:id/invoice', enforcePermissions('sales:read'), SalesController.getInvoiceData);

router.get(
  '/:id/invoice/download',
  enforcePermissions('invoices:download'),
  SalesController.downloadInvoicePdf,
);

export const salesRouter = router;
