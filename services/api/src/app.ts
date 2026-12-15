import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from './config/env.js';
import { requestLogger } from './middleware/requestLogger.js';
import { errorHandler } from './middleware/errorHandler.js';
import { globalApiRateLimiter } from './middleware/rateLimiter.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { userRoutes } from './modules/user/user.routes.js';
import { customerRoutes } from './modules/customer/customer.routes.js';
import { supplierRouter } from './modules/supplier/supplier.routes.js';
import { inventoryRouter } from './modules/inventory/inventory.routes.js';
import { salesRouter } from './modules/sales/sales.routes.js';
import {
  financingRouter,
  installmentsRouter,
  paymentsRouter,
  financeRouter,
} from './modules/finance/finance.routes.js';
import { vaultRoutes } from './modules/vault/vault.routes.js';
import { auditRoutes } from './modules/audit/audit.routes.js';
import { NotFoundError } from './utils/apiError.js';

function resolveTrustProxySetting(raw: string): boolean | number | string[] | string {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (lower === 'false' || lower === '0' || lower === '') return false;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  if (trimmed.includes(',')) {
    return trimmed
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return trimmed;
}

export function createApp(): Express {
  const app = express();

  // Reverse-proxy trust configured explicitly (never blanket true)
  app.set('trust proxy', resolveTrustProxySetting(config.TRUST_PROXY));

  // Security headers
  app.use(
    helmet({
      contentSecurityPolicy: false, // Managed separately for API
      crossOriginEmbedderPolicy: false,
    }),
  );

  // CORS Configuration
  app.use(
    cors({
      origin: config.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-CSRF-Token'],
      credentials: true,
      maxAge: 86400, // 24 hours
    }),
  );

  // Cookie and body parsing
  app.use(cookieParser(config.COOKIE_SECRET));
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Centralized request logging
  app.use(requestLogger);

  // Global API rate limiting wired from validated env config
  app.use(config.API_PREFIX, globalApiRateLimiter);

  // Health check routes
  app.use('/health', healthRoutes);
  app.use(`${config.API_PREFIX}/health`, healthRoutes);

  // Module 01: Authentication and User Management Routes
  app.use(`${config.API_PREFIX}/auth`, authRoutes);
  app.use(`${config.API_PREFIX}/users`, userRoutes);

  // Module 02: Customer Registry & KYC Processing Routes
  app.use(`${config.API_PREFIX}/customers`, customerRoutes);

  // Module 03: Rickshaw Inventory & Supplier Management Routes
  app.use(`${config.API_PREFIX}/suppliers`, supplierRouter);
  app.use(`${config.API_PREFIX}/inventory`, inventoryRouter);

  // Module 04: Sales Management, Vehicle Assignment & GST Invoicing Routes
  app.use(`${config.API_PREFIX}/sales`, salesRouter);

  // Module 05: Financing, Installments & Payment Receipts Routes
  app.use(`${config.API_PREFIX}/financing`, financingRouter);
  app.use(`${config.API_PREFIX}/installments`, installmentsRouter);
  app.use(`${config.API_PREFIX}/payments`, paymentsRouter);
  app.use(`${config.API_PREFIX}/finance`, financeRouter);

  // Module 06B: Centralized Document Vault Routes
  app.use(`${config.API_PREFIX}/vault/documents`, vaultRoutes);

  // Module 06C: Security Audit Log Routes (ADMIN-only)
  app.use(`${config.API_PREFIX}/audit`, auditRoutes);

  // Root redirect / basic info
  app.get('/', (_req, res) => {
    res.json({
      name: 'AutoDesk DMS API',
      branch: 'Sultanpur, Uttar Pradesh',
      version: '0.1.0',
      documentation: `${config.API_PREFIX}/docs`,
      health: '/health',
    });
  });

  // 404 Handler for undefined routes
  app.use((req, _res, next) => {
    next(new NotFoundError(`Route ${req.method} ${req.originalUrl} not found`));
  });

  // Centralized error handling middleware
  app.use(errorHandler);

  return app;
}
