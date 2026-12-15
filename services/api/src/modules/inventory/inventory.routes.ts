import { Router, type Request, type Response, type NextFunction } from 'express';
import multer, { MulterError } from 'multer';
import { inventoryController } from './inventory.controller.js';
import {
  authenticate,
  enforcePermissions,
  requireActiveUser,
} from '../../middleware/authMiddleware.js';
import { csrfProtection } from '../../middleware/csrfProtection.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import {
  purchaseEntryCreateSchema,
  purchaseQuerySchema,
  purchaseReceiveSchema,
  singleVehicleStockCreateSchema,
  vehicleDocumentUploadBodySchema,
  vehicleInventoryQuerySchema,
  vehicleModelCreateSchema,
  vehicleModelQuerySchema,
  vehicleModelStatusUpdateSchema,
  vehicleModelUpdateSchema,
  vehicleStockStatusUpdateSchema,
} from '@autodesk/validation';
import { BadRequestError } from '../../utils/apiError.js';
import { config } from '../../config/env.js';

const router = Router();

// Configure Multer for vehicle document & photo uploads (configurable max, PDF, JPEG, PNG)
const MAX_UPLOAD_BYTES = config.STORAGE_MAX_FILE_SIZE_MB * 1024 * 1024;
const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(
        new BadRequestError(
          `Invalid file type '${file.mimetype}'. Only PDF, JPEG, and PNG files are accepted.`,
        ),
      );
    }
  },
});

function handleFileUpload(fieldName: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const uploadHandler = multerUpload.single(fieldName);
    uploadHandler(req, res, (err) => {
      if (err) {
        if (err instanceof MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return next(
              new BadRequestError(
                `File size exceeds the ${config.STORAGE_MAX_FILE_SIZE_MB} MB maximum limit`,
              ),
            );
          }
          return next(new BadRequestError(`File upload error: ${err.message}`));
        }
        return next(err);
      }
      next();
    });
  };
}

// All inventory routes require authentication and active user
router.use(authenticate, requireActiveUser);

// ===========================================================================
// INVENTORY DASHBOARD & REPORTS (Real DB Aggregations)
// ===========================================================================
router.get(
  '/dashboard/summary',
  enforcePermissions('inventory:status:update', 'suppliers:read', 'purchases:read'),
  inventoryController.getDashboardSummary,
);

router.get(
  '/reports',
  enforcePermissions('inventory:status:update', 'suppliers:read'),
  inventoryController.getReports,
);

// ===========================================================================
// VEHICLE CATALOGUE / MODELS
// ===========================================================================
router.get(
  '/models',
  enforcePermissions('vehicle-models:read'),
  validateRequest({ query: vehicleModelQuerySchema }),
  inventoryController.listVehicleModels,
);

router.get(
  '/models/:id',
  enforcePermissions('vehicle-models:read'),
  inventoryController.getVehicleModelById,
);

router.post(
  '/models',
  csrfProtection,
  enforcePermissions('vehicle-models:create'),
  validateRequest({ body: vehicleModelCreateSchema }),
  inventoryController.createVehicleModel,
);

router.patch(
  '/models/:id',
  csrfProtection,
  enforcePermissions('vehicle-models:update'),
  validateRequest({ body: vehicleModelUpdateSchema }),
  inventoryController.updateVehicleModel,
);

router.patch(
  '/models/:id/status',
  csrfProtection,
  enforcePermissions('vehicle-models:deactivate'),
  validateRequest({ body: vehicleModelStatusUpdateSchema }),
  inventoryController.updateVehicleModelStatus,
);

router.delete(
  '/models/:id',
  csrfProtection,
  enforcePermissions('vehicle-models:deactivate'),
  inventoryController.deleteVehicleModel,
);

// ===========================================================================
// PURCHASES & STOCK RECEIVING
// ===========================================================================
router.get(
  '/purchases',
  enforcePermissions('purchases:read'),
  validateRequest({ query: purchaseQuerySchema }),
  inventoryController.listPurchaseEntries,
);

router.get(
  '/purchases/:id',
  enforcePermissions('purchases:read'),
  inventoryController.getPurchaseEntryById,
);

router.post(
  '/purchases',
  csrfProtection,
  enforcePermissions('purchases:create'),
  validateRequest({ body: purchaseEntryCreateSchema }),
  inventoryController.createPurchaseEntry,
);

router.post(
  '/purchases/:id/receive',
  csrfProtection,
  enforcePermissions('purchases:receive'),
  validateRequest({ body: purchaseReceiveSchema }),
  inventoryController.receiveStock,
);

// ===========================================================================
// INDIVIDUAL VEHICLE INVENTORY
// ===========================================================================
router.get(
  '/vehicles',
  enforcePermissions('suppliers:read'), // General view permission
  validateRequest({ query: vehicleInventoryQuerySchema }),
  inventoryController.listInventory,
);

router.get(
  '/vehicles/:id',
  enforcePermissions('suppliers:read'),
  inventoryController.getVehicleById,
);

router.post(
  '/vehicles/direct',
  csrfProtection,
  enforcePermissions('purchases:receive'),
  validateRequest({ body: singleVehicleStockCreateSchema }),
  inventoryController.createSingleVehicleStock,
);

router.patch(
  '/vehicles/:id/status',
  csrfProtection,
  enforcePermissions('inventory:status:update'),
  validateRequest({ body: vehicleStockStatusUpdateSchema }),
  inventoryController.updateVehicleStatus,
);

// ===========================================================================
// VEHICLE DOCUMENTS & PHOTOS
// ===========================================================================
router.post(
  '/vehicles/:id/documents',
  csrfProtection,
  enforcePermissions('vehicle-documents:upload'),
  handleFileUpload('file'),
  validateRequest({ body: vehicleDocumentUploadBodySchema }),
  inventoryController.uploadVehicleDocument,
);

router.get(
  '/vehicles/:id/documents/:docId/download',
  enforcePermissions('vehicle-documents:read'),
  inventoryController.getVehicleDocumentDownloadUrl,
);

router.delete(
  '/vehicles/:id/documents/:docId',
  csrfProtection,
  enforcePermissions('vehicle-documents:delete'),
  inventoryController.deleteVehicleDocument,
);

export { router as inventoryRouter };
