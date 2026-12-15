import { Router, type Request, type Response, type NextFunction } from 'express';
import multer, { MulterError } from 'multer';
import { customerController } from './customer.controller.js';
import {
  authenticate,
  enforcePermissions,
  requireActiveUser,
} from '../../middleware/authMiddleware.js';
import { csrfProtection } from '../../middleware/csrfProtection.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import {
  customerCreateSchema,
  customerDocumentStatusUpdateSchema,
  customerDocumentUploadBodySchema,
  customerQuerySchema,
  customerUpdateSchema,
  kycStatusUpdateSchema,
} from '@autodesk/validation';
import { BadRequestError } from '../../utils/apiError.js';
import { config } from '../../config/env.js';

const router = Router();

// Configure Multer for in-memory private storage uploads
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

// Middleware to wrap multer and transform MulterErrors to AppError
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

// All customer routes require authentication and active user status
router.use(authenticate, requireActiveUser);

/* -------------------------------------------------------------------------- */
/* Customer Profile Routes                                                    */
/* -------------------------------------------------------------------------- */

// List customers with search, status filters, and pagination
router.get(
  '/',
  enforcePermissions('customers:read'),
  validateRequest({ query: customerQuerySchema }),
  customerController.listCustomers.bind(customerController),
);

// Register a new customer
router.post(
  '/',
  csrfProtection,
  enforcePermissions('customers:write'),
  validateRequest({ body: customerCreateSchema }),
  customerController.createCustomer.bind(customerController),
);

// Get customer details by ID (including KYC summary and documents)
router.get(
  '/:id',
  enforcePermissions('customers:read'),
  customerController.getCustomerById.bind(customerController),
);

// Update customer profile
router.patch(
  '/:id',
  csrfProtection,
  enforcePermissions('customers:write'),
  validateRequest({ body: customerUpdateSchema }),
  customerController.updateCustomer.bind(customerController),
);

// Archive customer record (Admin only)
router.patch(
  '/:id/archive',
  csrfProtection,
  enforcePermissions('customers:archive'),
  customerController.archiveCustomer.bind(customerController),
);

// Update KYC review status (Admin or Manager)
router.patch(
  '/:id/kyc-status',
  csrfProtection,
  enforcePermissions('customers:kyc:review'),
  validateRequest({ body: kycStatusUpdateSchema }),
  customerController.updateKycStatus.bind(customerController),
);

/* -------------------------------------------------------------------------- */
/* Customer Document Management Routes                                        */
/* -------------------------------------------------------------------------- */

// Upload a new customer document
router.post(
  '/:customerId/documents',
  csrfProtection,
  enforcePermissions('documents:upload'),
  handleFileUpload('file'),
  validateRequest({ body: customerDocumentUploadBodySchema }),
  customerController.uploadDocument.bind(customerController),
);

// List all documents for a customer
router.get(
  '/:customerId/documents',
  enforcePermissions('documents:read'),
  customerController.listDocuments.bind(customerController),
);

// Get specific document metadata (with IDOR protection)
router.get(
  '/:customerId/documents/:documentId',
  enforcePermissions('documents:read'),
  customerController.getDocumentById.bind(customerController),
);

// Generate short-lived presigned download URL for document (with IDOR protection)
router.get(
  '/:customerId/documents/:documentId/download',
  enforcePermissions('documents:read'),
  customerController.getDownloadUrl.bind(customerController),
);

// Update document review status (Admin or Manager)
router.patch(
  '/:customerId/documents/:documentId/status',
  csrfProtection,
  enforcePermissions('documents:review'),
  validateRequest({ body: customerDocumentStatusUpdateSchema }),
  customerController.updateDocumentStatus.bind(customerController),
);

// Delete customer document (Admin only)
router.delete(
  '/:customerId/documents/:documentId',
  csrfProtection,
  enforcePermissions('documents:delete'),
  customerController.deleteDocument.bind(customerController),
);

export const customerRoutes = router;
