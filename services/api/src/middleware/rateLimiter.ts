import rateLimit from 'express-rate-limit';
import { config } from '../config/env.js';
import { sendError } from '../utils/apiResponse.js';

export function createLoginRateLimiter(maxAttempts = config.LOGIN_RATE_LIMIT_MAX) {
  return rateLimit({
    windowMs: config.RATE_LIMIT_WINDOW_MS,
    max: maxAttempts,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      sendError(
        res,
        429,
        'TOO_MANY_REQUESTS',
        'Too many login attempts. Please wait 15 minutes before trying again.',
      );
    },
  });
}

export function createGlobalApiRateLimiter(
  windowMs = config.RATE_LIMIT_WINDOW_MS,
  maxRequests = config.RATE_LIMIT_MAX_REQUESTS,
) {
  return rateLimit({
    windowMs,
    max: maxRequests,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.path === '/health' || req.path.startsWith('/health/'),
    handler: (_req, res) => {
      sendError(
        res,
        429,
        'TOO_MANY_REQUESTS',
        'API rate limit exceeded. Please wait before retrying requests.',
      );
    },
  });
}

export const loginRateLimiter = createLoginRateLimiter();

export const globalApiRateLimiter = createGlobalApiRateLimiter();

export const passwordResetRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5, // 5 attempts per hour per IP
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    sendError(
      res,
      429,
      'TOO_MANY_REQUESTS',
      'Too many password reset requests. Please wait an hour before trying again.',
    );
  },
});
