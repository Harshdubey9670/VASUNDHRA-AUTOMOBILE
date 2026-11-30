import { Router } from 'express';
import { supplierController } from './supplier.controller.js';
import {
  authenticate,
  enforcePermissions,
  requireActiveUser,
} from '../../middleware/authMiddleware.js';
import { csrfProtection } from '../../middleware/csrfProtection.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import {
  supplierCreateSchema,
  supplierQuerySchema,
  supplierStatusUpdateSchema,
  supplierUpdateSchema,
} from '@autodesk/validation';

const router = Router();

// All supplier routes require authentication and active user status
router.use(authenticate, requireActiveUser);

// List suppliers with filtering and search
router.get(
  '/',
  enforcePermissions('suppliers:read'),
  validateRequest({ query: supplierQuerySchema }),
  supplierController.listSuppliers,
);

// Get single supplier by ID with metrics
router.get('/:id', enforcePermissions('suppliers:read'), supplierController.getSupplierById);

// Create supplier (distributor, manufacturer, dealer, other)
router.post(
  '/',
  csrfProtection,
  enforcePermissions('suppliers:create'),
  validateRequest({ body: supplierCreateSchema }),
  supplierController.createSupplier,
);

// Update supplier details
router.patch(
  '/:id',
  csrfProtection,
  enforcePermissions('suppliers:update'),
  validateRequest({ body: supplierUpdateSchema }),
  supplierController.updateSupplier,
);

// Update supplier status (ACTIVE / INACTIVE)
router.patch(
  '/:id/status',
  csrfProtection,
  enforcePermissions('suppliers:deactivate'),
  validateRequest({ body: supplierStatusUpdateSchema }),
  supplierController.updateSupplierStatus,
);

// Delete supplier (ADMIN only, blocked if purchase or inventory history exists)
router.delete(
  '/:id',
  csrfProtection,
  enforcePermissions('suppliers:deactivate'),
  supplierController.deleteSupplier,
);

export { router as supplierRouter };
