import { Router } from 'express';
import { userController } from './user.controller.js';
import { authenticate, authorize } from '../../middleware/authMiddleware.js';
import { csrfProtection } from '../../middleware/csrfProtection.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import {
  createUserSchema,
  updateUserSchema,
  updateUserStatusSchema,
  updateUserRoleSchema,
  paginationQuerySchema,
} from '@autodesk/validation';

const router = Router();

// All user management routes require ADMIN role and active authentication
router.use(authenticate);
router.use(authorize('ADMIN'));

router.get('/', validateRequest({ query: paginationQuerySchema }), (req, res, next) =>
  userController.listUsers(req, res, next),
);

router.get('/:id', (req, res, next) => userController.getUserById(req, res, next));

router.post('/', csrfProtection, validateRequest({ body: createUserSchema }), (req, res, next) =>
  userController.createUser(req, res, next),
);

router.patch(
  '/:id',
  csrfProtection,
  validateRequest({ body: updateUserSchema }),
  (req, res, next) => userController.updateUser(req, res, next),
);

router.patch(
  '/:id/status',
  csrfProtection,
  validateRequest({ body: updateUserStatusSchema }),
  (req, res, next) => userController.updateUserStatus(req, res, next),
);

router.patch(
  '/:id/role',
  csrfProtection,
  validateRequest({ body: updateUserRoleSchema }),
  (req, res, next) => userController.updateUserRole(req, res, next),
);

export const userRoutes = router;
