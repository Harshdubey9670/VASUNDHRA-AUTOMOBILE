import { Router, type Request, type Response, type NextFunction } from 'express';
import multer, { MulterError } from 'multer';
import {
  vaultDocumentArchiveSchema,
  vaultDocumentIdParamSchema,
  vaultDocumentQuerySchema,
  vaultDocumentReviewSchema,
  vaultDocumentSourceQuerySchema,
  vaultDocumentUploadBodySchema,
} from '@autodesk/validation';
import {
  authenticate,
  enforcePermissions,
  requireActiveUser,
} from '../../middleware/authMiddleware.js';
import { csrfProtection } from '../../middleware/csrfProtection.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { BadRequestError } from '../../utils/apiError.js';
import { config } from '../../config/env.js';
import { vaultController } from './vault.controller.js';

const router = Router();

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

const vaultDetailScopeQuerySchema = vaultDocumentQuerySchema.pick({
  source: true,
  customerId: true,
  vehicleInventoryId: true,
  saleId: true,
});

// All vault routes require authenticated active users
router.use(authenticate, requireActiveUser);

// Vault KPI Summary (must precede /:id route)
router.get('/summary', enforcePermissions('documents:read'), vaultController.getSummary);

// Unified Vault List & Search
router.get(
  '/',
  enforcePermissions('documents:read'),
  validateRequest({ query: vaultDocumentQuerySchema }),
  vaultController.listDocuments,
);

// Upload Document to Encrypted Vault
router.post(
  '/',
  csrfProtection,
  enforcePermissions('documents:upload'),
  handleFileUpload('file'),
  validateRequest({ body: vaultDocumentUploadBodySchema }),
  vaultController.uploadDocument,
);

// Get Single Document Detail (with IDOR scope guards)
router.get(
  '/:id',
  enforcePermissions('documents:read'),
  validateRequest({ params: vaultDocumentIdParamSchema, query: vaultDetailScopeQuerySchema }),
  vaultController.getDocumentById,
);

// Generate Short-Lived Presigned Download URL
router.get(
  '/:id/download',
  enforcePermissions('documents:read'),
  validateRequest({ params: vaultDocumentIdParamSchema, query: vaultDetailScopeQuerySchema }),
  vaultController.getDownloadUrl,
);

// Review Document Status
router.patch(
  '/:id/status',
  csrfProtection,
  enforcePermissions('documents:review'),
  validateRequest({
    params: vaultDocumentIdParamSchema,
    query: vaultDocumentSourceQuerySchema,
    body: vaultDocumentReviewSchema,
  }),
  vaultController.reviewDocument,
);

// Archive Document (Soft)
router.patch(
  '/:id/archive',
  csrfProtection,
  enforcePermissions('documents:archive'),
  validateRequest({
    params: vaultDocumentIdParamSchema,
    query: vaultDocumentSourceQuerySchema,
    body: vaultDocumentArchiveSchema,
  }),
  vaultController.archiveDocument,
);

// Restore Archived Document
router.patch(
  '/:id/restore',
  csrfProtection,
  enforcePermissions('documents:archive'),
  validateRequest({
    params: vaultDocumentIdParamSchema,
    query: vaultDocumentSourceQuerySchema,
    body: vaultDocumentArchiveSchema,
  }),
  vaultController.restoreDocument,
);

// ADMIN-Only Permanent Deletion (S3 + DB)
router.delete(
  '/:id',
  csrfProtection,
  enforcePermissions('documents:delete'),
  validateRequest({
    params: vaultDocumentIdParamSchema,
    query: vaultDocumentSourceQuerySchema,
  }),
  vaultController.deleteDocument,
);

export const vaultRoutes = router;
