import { z } from 'zod';

export const envBaseSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ENV: z.enum(['development', 'test', 'staging', 'production']).optional(),
  PORT: z.coerce.number().int().positive().default(5000),
  API_PREFIX: z.string().default('/api/v1'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),

  // Database
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  STAGING_MONGODB_URI: z.string().trim().optional(),
  STAGING_MONGO_IPV4_ONLY: z
    .string()
    .optional()
    .default('false')
    .transform((val) => val.toLowerCase() === 'true'),
  MONGODB_DEBUG: z
    .string()
    .optional()
    .transform((val) => val === 'true'),

  // Authentication & Security
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters long'),
  ACCESS_TOKEN_EXPIRES_IN: z.string().default('15m'),
  REFRESH_TOKEN_SECRET: z
    .string()
    .min(16, 'REFRESH_TOKEN_SECRET must be at least 16 characters long')
    .optional(),
  REFRESH_TOKEN_EXPIRES_IN: z.string().default('30d'),
  COOKIE_SECRET: z
    .string()
    .min(16, 'COOKIE_SECRET must be at least 16 characters long')
    .default('autodesk_cookie_signing_secret_min_16_chars'),
  OWNER_BOOTSTRAP_SECRET: z
    .string()
    .min(16, 'OWNER_BOOTSTRAP_SECRET must be at least 16 characters long')
    .default('autodesk_owner_bootstrap_secret_sultanpur_2026'),

  // Document Storage (S3-compatible: AWS S3, Cloudflare R2, MinIO)
  STORAGE_PROVIDER: z.enum(['s3', 'r2', 'minio', 'local']).default('s3'),
  STORAGE_ENDPOINT: z.string().trim().optional(),
  STORAGE_REGION: z.string().trim().default('ap-south-1'),
  STORAGE_BUCKET: z.string().trim().min(1).default('autodesk-documents-private'),
  STORAGE_ACCESS_KEY_ID: z.string().trim().optional(),
  STORAGE_SECRET_ACCESS_KEY: z.string().trim().optional(),
  STORAGE_FORCE_PATH_STYLE: z
    .string()
    .optional()
    .transform((val) => val === 'true'),
  STORAGE_SSE_MODE: z.enum(['AES256', 'aws:kms', 'none']).default('AES256'),
  STORAGE_KMS_KEY_ID: z.string().trim().optional(),
  STORAGE_PRESIGN_EXPIRY_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  STORAGE_MAX_FILE_SIZE_MB: z.coerce.number().positive().max(25).default(5),

  // Security: Reverse proxy & Rate Limiting
  TRUST_PROXY: z
    .string()
    .trim()
    .default('false')
    .refine((val) => val.toLowerCase() !== 'true', {
      message:
        'TRUST_PROXY must not be set to open "true". Use "false", hop count (e.g. "1"), or trusted CIDR/loopback.',
    }),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000), // 15 mins
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(1000),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),

  // Automated Background Scheduler (HIGH-05)
  SCHEDULER_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((val) => val.toLowerCase() === 'true'),
  SCHEDULER_TIMEZONE: z.string().trim().min(1).default('Asia/Kolkata'),
  SCHEDULER_OVERDUE_INTERVAL_MS: z.coerce.number().int().min(1000).default(3600000),
  SCHEDULER_RESERVATION_INTERVAL_MS: z.coerce.number().int().min(1000).default(900000),
  SCHEDULER_LOCK_TTL_MS: z.coerce.number().int().min(5000).default(300000),
  SCHEDULER_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),

  // Production Email Provider (HIGH-06)
  EMAIL_PROVIDER: z.enum(['smtp', 'ses', 'test']).default('test'),
  EMAIL_FROM: z.string().trim().optional(),
  SMTP_HOST: z.string().trim().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z
    .string()
    .optional()
    .default('false')
    .transform((val) => val.toLowerCase() === 'true'),
  SMTP_USER: z.string().trim().optional(),
  SMTP_PASSWORD: z.string().optional(),
  AWS_SES_REGION: z.string().trim().optional(),
  AWS_SES_ACCESS_KEY_ID: z.string().trim().optional(),
  AWS_SES_SECRET_ACCESS_KEY: z.string().optional(),
  EMAIL_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  EMAIL_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(2),
  FRONTEND_URL: z.string().trim().optional(),

  // Dealership Legal & GST Configuration (must be set explicitly for live invoicing)
  DEALERSHIP_LEGAL_NAME: z.string().trim().optional(),
  DEALERSHIP_TRADE_NAME: z.string().trim().optional(),
  DEALERSHIP_ADDRESS: z.string().trim().optional(),
  DEALERSHIP_CITY: z.string().trim().default('Sultanpur'),
  DEALERSHIP_STATE: z.string().trim().default('Uttar Pradesh'),
  DEALERSHIP_STATE_CODE: z.string().trim().default('09'),
  DEALERSHIP_PINCODE: z.string().trim().default('228001'),
  DEALERSHIP_PHONE: z.string().trim().optional(),
  DEALERSHIP_EMAIL: z.string().trim().optional(),
  DEALERSHIP_GSTIN: z.string().trim().optional(),

  // Logging
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'http', 'debug']).default('info'),
});

const KNOWN_INSECURE_SECRET_MARKERS = [
  'autodesk_cookie_signing_secret_min_16_chars',
  'autodesk_owner_bootstrap_secret_sultanpur_2026',
  'test_jwt_secret_min_16_characters_needed',
  'replace_with',
  'changeme',
];

const GSTIN_FORMAT_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

/**
 * Validates that a MongoDB connection URI does not disable TLS or certificate verification,
 * and requires TLS (`mongodb+srv://` or `tls=true`/`ssl=true`) for strict environments.
 */
export function isTlsSecureMongoUri(uri: string): boolean {
  const trimmed = uri.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();

  // Never allow insecure TLS bypass flags
  if (
    /(?:^|[?&])(tls|ssl)=false(?:&|$)/i.test(lower) ||
    /(?:^|[?&])tlsallowinvalidcertificates=true(?:&|$)/i.test(lower) ||
    /(?:^|[?&])tlsallowinvalidhostnames=true(?:&|$)/i.test(lower) ||
    /(?:^|[?&])tlsinsecure=true(?:&|$)/i.test(lower)
  ) {
    return false;
  }

  if (lower.startsWith('mongodb+srv://')) {
    return true;
  }

  return /(?:^|[?&])(tls|ssl)=true(?:&|$)/i.test(lower);
}

export function looksLikeStagingUri(uri: string): boolean {
  return /(?:^|[/.?_-])staging(?:$|[/?&._-])/i.test(uri.split('@').pop() || uri);
}

export function looksLikeProductionUri(uri: string): boolean {
  return /(?:^|[/.?_-])prod(?:uction)?(?:$|[/?&._-])/i.test(uri.split('@').pop() || uri);
}

function isWeakSecret(val: string | undefined): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  if (trimmed.length < 32) return true;
  const lower = trimmed.toLowerCase();
  return KNOWN_INSECURE_SECRET_MARKERS.some((marker) => lower.includes(marker));
}

function isValidIanaTimezone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

function hasValidEmailAddress(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  // Accepts either `user@domain.com` or `Display Name <user@domain.com>`
  const angleMatch = trimmed.match(/<([^<>]+)>$/);
  const candidate = angleMatch ? angleMatch[1]?.trim() : trimmed;
  return Boolean(candidate && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate));
}

export const envSchema = envBaseSchema.superRefine((data, ctx) => {
  if (!isValidIanaTimezone(data.SCHEDULER_TIMEZONE)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['SCHEDULER_TIMEZONE'],
      message: 'SCHEDULER_TIMEZONE must be a valid IANA timezone (e.g. Asia/Kolkata)',
    });
  }

  if (data.DEALERSHIP_GSTIN && !GSTIN_FORMAT_REGEX.test(data.DEALERSHIP_GSTIN.toUpperCase())) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['DEALERSHIP_GSTIN'],
      message: 'DEALERSHIP_GSTIN must be a valid 15-character Indian GSTIN when supplied',
    });
  }

  if (data.EMAIL_PROVIDER === 'smtp') {
    if (!data.SMTP_HOST) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMTP_HOST'],
        message: 'SMTP_HOST is required when EMAIL_PROVIDER is smtp',
      });
    }
    if (!hasValidEmailAddress(data.EMAIL_FROM)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['EMAIL_FROM'],
        message: 'Valid EMAIL_FROM sender address is required when EMAIL_PROVIDER is smtp',
      });
    }
    if (data.APP_ENV === 'staging') {
      const activeStagingUri = data.STAGING_MONGODB_URI || data.MONGODB_URI;
      if (looksLikeProductionUri(activeStagingUri)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [data.STAGING_MONGODB_URI ? 'STAGING_MONGODB_URI' : 'MONGODB_URI'],
          message: 'Staging environment must not connect to a production database URI.',
        });
      }
      if (!isTlsSecureMongoUri(activeStagingUri)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [data.STAGING_MONGODB_URI ? 'STAGING_MONGODB_URI' : 'MONGODB_URI'],
          message:
            'Staging database URI must enforce TLS with valid certificate verification (mongodb+srv:// or tls=true).',
        });
      }
      try {
        const dbPath = new URL(activeStagingUri).pathname.replace(/^\/+/, '');
        if (dbPath !== 'autodesk_staging') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [data.STAGING_MONGODB_URI ? 'STAGING_MONGODB_URI' : 'MONGODB_URI'],
            message: 'Staging database name must be "autodesk_staging".',
          });
        }
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [data.STAGING_MONGODB_URI ? 'STAGING_MONGODB_URI' : 'MONGODB_URI'],
          message: 'Staging MongoDB URI must be a valid connection URL.',
        });
      }
    }

    if (data.NODE_ENV === 'production') {
      if (!data.SMTP_USER) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SMTP_USER'],
          message: 'SMTP_USER is required for SMTP in production',
        });
      }
      if (!data.SMTP_PASSWORD) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SMTP_PASSWORD'],
          message: 'SMTP_PASSWORD is required for SMTP in production',
        });
      }
    }
  }

  if (data.EMAIL_PROVIDER === 'ses') {
    if (!data.AWS_SES_REGION) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AWS_SES_REGION'],
        message: 'AWS_SES_REGION is required when EMAIL_PROVIDER is ses',
      });
    }
    if (!hasValidEmailAddress(data.EMAIL_FROM)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['EMAIL_FROM'],
        message: 'Valid EMAIL_FROM sender address is required when EMAIL_PROVIDER is ses',
      });
    }
  }

  if (data.STAGING_MONGO_IPV4_ONLY && (data.APP_ENV !== 'staging' || data.NODE_ENV === 'test')) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['STAGING_MONGO_IPV4_ONLY'],
      message:
        'STAGING_MONGO_IPV4_ONLY=true is permitted only when APP_ENV=staging and never in production, development, or test.',
    });
  }

  if (data.APP_ENV === 'staging') {
    const activeStagingUri = data.STAGING_MONGODB_URI || data.MONGODB_URI;
    if (looksLikeProductionUri(activeStagingUri)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [data.STAGING_MONGODB_URI ? 'STAGING_MONGODB_URI' : 'MONGODB_URI'],
        message: 'Staging environment must not connect to a production database URI.',
      });
    }
    if (!isTlsSecureMongoUri(activeStagingUri)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [data.STAGING_MONGODB_URI ? 'STAGING_MONGODB_URI' : 'MONGODB_URI'],
        message:
          'Staging database URI must enforce TLS with valid certificate verification (mongodb+srv:// or tls=true).',
      });
    }
    try {
      const dbPath = new URL(activeStagingUri).pathname.replace(/^\/+/, '');
      if (dbPath !== 'autodesk_staging') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [data.STAGING_MONGODB_URI ? 'STAGING_MONGODB_URI' : 'MONGODB_URI'],
          message: 'Staging database name must be "autodesk_staging".',
        });
      }
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [data.STAGING_MONGODB_URI ? 'STAGING_MONGODB_URI' : 'MONGODB_URI'],
        message: 'Staging MongoDB URI must be a valid connection URL.',
      });
    }
  }

  if (data.NODE_ENV === 'production') {
    const requiredSecrets: Array<{ key: keyof typeof data; val?: string }> = [
      { key: 'JWT_SECRET', val: data.JWT_SECRET },
      { key: 'REFRESH_TOKEN_SECRET', val: data.REFRESH_TOKEN_SECRET },
      { key: 'COOKIE_SECRET', val: data.COOKIE_SECRET },
      { key: 'OWNER_BOOTSTRAP_SECRET', val: data.OWNER_BOOTSTRAP_SECRET },
    ];

    for (const item of requiredSecrets) {
      if (!item.val || item.val.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [item.key],
          message: `${String(item.key)} must be explicitly configured in production`,
        });
      } else if (isWeakSecret(item.val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [item.key],
          message: `${String(item.key)} in production must be at least 32 characters and must not match development/placeholder defaults`,
        });
      }
    }

    if (
      data.JWT_SECRET &&
      data.REFRESH_TOKEN_SECRET &&
      data.JWT_SECRET.trim() === data.REFRESH_TOKEN_SECRET.trim()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['REFRESH_TOKEN_SECRET'],
        message: 'REFRESH_TOKEN_SECRET must be distinct from JWT_SECRET in production',
      });
    }

    if (data.EMAIL_PROVIDER === 'test') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['EMAIL_PROVIDER'],
        message: 'EMAIL_PROVIDER cannot be set to "test" in production. Use "smtp" or "ses".',
      });
    }

    const effectiveAppEnv = data.APP_ENV ?? 'production';

    if (effectiveAppEnv !== 'staging') {
      if (data.STAGING_MONGODB_URI && data.STAGING_MONGODB_URI === data.MONGODB_URI) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['MONGODB_URI'],
          message: 'Production MONGODB_URI must never match STAGING_MONGODB_URI.',
        });
      }
      if (looksLikeStagingUri(data.MONGODB_URI)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['MONGODB_URI'],
          message: 'Production MONGODB_URI must not reference a staging cluster or database.',
        });
      }
      if (!isTlsSecureMongoUri(data.MONGODB_URI)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['MONGODB_URI'],
          message:
            'Production MONGODB_URI must use TLS (mongodb+srv:// or tls=true) without disabling certificate verification.',
        });
      }
    }
  }
});

export type EnvConfig = z.infer<typeof envSchema>;
