import { z } from 'zod';

export const envBaseSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  API_PREFIX: z.string().default('/api/v1'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),

  // Database
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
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

function isWeakSecret(val: string | undefined): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  if (trimmed.length < 32) return true;
  const lower = trimmed.toLowerCase();
  return KNOWN_INSECURE_SECRET_MARKERS.some((marker) => lower.includes(marker));
}

export const envSchema = envBaseSchema.superRefine((data, ctx) => {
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
  }
});

export type EnvConfig = z.infer<typeof envSchema>;
