import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  envSchema,
  looksLikeProductionUri,
  looksLikeStagingUri,
  type EnvConfig,
} from '@autodesk/validation';

// Support ES modules __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_ENV_SEARCH_DIRS = [
  path.resolve(__dirname, '../..'),
  path.resolve(__dirname, '../../../..'),
];

const SENSITIVE_ENV_PATHS = new Set([
  'MONGODB_URI',
  'STAGING_MONGODB_URI',
  'JWT_SECRET',
  'REFRESH_TOKEN_SECRET',
  'COOKIE_SECRET',
  'OWNER_BOOTSTRAP_SECRET',
  'STORAGE_ACCESS_KEY_ID',
  'STORAGE_SECRET_ACCESS_KEY',
  'SMTP_PASSWORD',
  'AWS_SES_SECRET_ACCESS_KEY',
]);

function sanitizeEnvIssueMessage(pathKey: string, message: string): string {
  if (SENSITIVE_ENV_PATHS.has(pathKey) || /secret|password|token|uri|key/i.test(pathKey)) {
    // Strip any Zod-interpolated received values or credentials from error strings
    return message
      .replace(/received\s+['"][^'"]*['"]/gi, 'received [REDACTED]')
      .replace(/\/\/[^@\s]+@/g, '//[REDACTED]@');
  }
  return message;
}

/**
 * Loads environment files and validates configuration without leaking `.env`
 * staging/production settings into isolated `NODE_ENV=test` runs.
 */
export function loadApiEnvironment(
  targetEnv: NodeJS.ProcessEnv = process.env,
  envSearchDirs: string[] = DEFAULT_ENV_SEARCH_DIRS,
): EnvConfig {
  const nodeEnv = targetEnv.NODE_ENV || 'development';

  if (nodeEnv === 'test') {
    for (const dir of envSearchDirs) {
      dotenv.config({
        path: path.resolve(dir, '.env.test'),
        processEnv: targetEnv as dotenv.DotenvPopulateInput,
        override: false,
      });
    }
    // Enforce isolated test scope regardless of ambient/root .env APP_ENV
    targetEnv.NODE_ENV = 'test';
    targetEnv.APP_ENV = 'test';
    targetEnv.STAGING_MONGO_IPV4_ONLY = 'false';
    targetEnv.MONGODB_URI = targetEnv.MONGODB_URI || 'mongodb://localhost:27017/autodesk_test';
    targetEnv.JWT_SECRET = targetEnv.JWT_SECRET || 'test_jwt_secret_min_16_characters_needed';
  } else {
    for (const dir of envSearchDirs) {
      dotenv.config({
        path: path.resolve(dir, '.env'),
        processEnv: targetEnv as dotenv.DotenvPopulateInput,
        override: false,
      });
    }
  }

  const parseResult = envSchema.safeParse(targetEnv);

  if (!parseResult.success) {
    const formattedErrors = parseResult.error.issues
      .map((issue) => {
        const pathKey = issue.path.join('.');
        return `  - [${pathKey}] ${sanitizeEnvIssueMessage(pathKey, issue.message)}`;
      })
      .join('\n');

    console.error(`\n❌ [AutoDesk API] Environment Configuration Error:\n${formattedErrors}\n`);
    throw new Error(`Invalid environment configuration:\n${formattedErrors}`);
  }

  return parseResult.data;
}

const configData = loadApiEnvironment(process.env);

export const config: EnvConfig = configData;
export const appEnv =
  config.APP_ENV || (config.NODE_ENV === 'production' ? 'production' : config.NODE_ENV);
export const isProduction = config.NODE_ENV === 'production';
export const isStaging = appEnv === 'staging';
export const isDevelopment = config.NODE_ENV === 'development';
export const isTest = config.NODE_ENV === 'test';

export function resolveActiveMongoUri(cfg: EnvConfig = config): string {
  const resolvedEnv = cfg.APP_ENV || (cfg.NODE_ENV === 'production' ? 'production' : cfg.NODE_ENV);
  if (resolvedEnv === 'staging') {
    const uri = cfg.STAGING_MONGODB_URI || cfg.MONGODB_URI;
    if (looksLikeProductionUri(uri)) {
      throw new Error('Staging runtime refused to use a production MongoDB URI.');
    }
    return uri;
  }

  if (cfg.NODE_ENV === 'production' && resolvedEnv === 'production') {
    if (
      (cfg.STAGING_MONGODB_URI && cfg.MONGODB_URI === cfg.STAGING_MONGODB_URI) ||
      looksLikeStagingUri(cfg.MONGODB_URI)
    ) {
      throw new Error('Production runtime refused to connect to staging MongoDB credentials.');
    }
  }

  return cfg.MONGODB_URI;
}
