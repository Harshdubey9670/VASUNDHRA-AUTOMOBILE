import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { envSchema, type EnvConfig } from '@autodesk/validation';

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
export const isProduction = config.NODE_ENV === 'production';
export const isDevelopment = config.NODE_ENV === 'development';
export const isTest = config.NODE_ENV === 'test';
