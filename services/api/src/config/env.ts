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

// Load appropriate .env file based on NODE_ENV
const nodeEnv = process.env.NODE_ENV || 'development';

if (nodeEnv === 'test') {
  dotenv.config({ path: path.resolve(__dirname, '../../.env.test'), override: false });
}
dotenv.config({ path: path.resolve(__dirname, '../../.env'), override: false });
dotenv.config({ path: path.resolve(__dirname, '../../../../.env'), override: false });

const parseResult = envSchema.safeParse(process.env);

if (!parseResult.success) {
  const formattedErrors = parseResult.error.issues
    .map((issue) => `  - [${issue.path.join('.')}] ${issue.message}`)
    .join('\n');

  // When running tests, provide fallback for required variables if not provided
  if (nodeEnv === 'test') {
    process.env.MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/autodesk_test';
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_min_16_characters_needed';
  } else {
    console.error(`\n❌ [AutoDesk API] Environment Configuration Error:\n${formattedErrors}\n`);
    throw new Error(`Invalid environment configuration: ${parseResult.error.message}`);
  }
}

// Re-parse with fallbacks applied if test mode
const configData = envSchema.parse(process.env);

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
