import { Router } from 'express';
import { authController } from './auth.controller.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { authenticate } from '../../middleware/authMiddleware.js';
import { csrfProtection } from '../../middleware/csrfProtection.js';
import { loginRateLimiter, passwordResetRateLimiter } from '../../middleware/rateLimiter.js';
import {
  loginSchema,
  firstOwnerBootstrapSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from '@autodesk/validation';

const router = Router();

// One-time first owner bootstrap (fails once an ADMIN exists)
router.post(
  '/setup/first-owner',
  validateRequest({ body: firstOwnerBootstrapSchema }),
  (req, res, next) => authController.bootstrapFirstOwner(req, res, next),
);

// Login with progressive rate-limiting
router.post('/login', loginRateLimiter, validateRequest({ body: loginSchema }), (req, res, next) =>
  authController.login(req, res, next),
);

// Refresh access token with rotation
router.post('/refresh', (req, res, next) => authController.refresh(req, res, next));

// Logout (terminates session & clears cookies)
router.post('/logout', (req, res, next) => authController.logout(req, res, next));

// Current authenticated user profile
router.get('/me', authenticate, (req, res, next) => authController.getMe(req, res, next));

// Password management
router.post(
  '/change-password',
  authenticate,
  csrfProtection,
  validateRequest({ body: changePasswordSchema }),
  (req, res, next) => authController.changePassword(req, res, next),
);

router.post(
  '/forgot-password',
  passwordResetRateLimiter,
  validateRequest({ body: forgotPasswordSchema }),
  (req, res, next) => authController.forgotPassword(req, res, next),
);

router.post(
  '/reset-password',
  passwordResetRateLimiter,
  validateRequest({ body: resetPasswordSchema }),
  (req, res, next) => authController.resetPassword(req, res, next),
);

// Session management
router.get('/sessions', authenticate, (req, res, next) =>
  authController.getSessions(req, res, next),
);

router.delete('/sessions/:sessionId', authenticate, csrfProtection, (req, res, next) =>
  authController.revokeSession(req, res, next),
);

export const authRoutes = router;
