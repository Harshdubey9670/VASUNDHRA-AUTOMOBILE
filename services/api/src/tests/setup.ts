import { beforeAll, afterAll } from 'vitest';
import { dbConnection } from '../database/connection.js';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.APP_ENV = 'test';
  process.env.PORT = '5001';
  process.env.MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/autodesk_test';
  process.env.JWT_SECRET = 'test_jwt_secret_min_16_characters_needed';
  process.env.COOKIE_SECRET = 'test_cookie_secret_min_16_characters_needed';
  process.env.OWNER_BOOTSTRAP_SECRET = 'autodesk_owner_bootstrap_secret_sultanpur_2026';
  process.env.LOG_LEVEL = 'error'; // Keep test logs clean

  try {
    await dbConnection.connect(process.env.MONGODB_URI);
  } catch (err) {
    // If local MongoDB is not running, warn but don't fail immediately
    console.warn('MongoDB connection not available in test environment:', err);
  }
});

afterAll(async () => {
  try {
    await dbConnection.disconnect();
  } catch {
    // Ignore teardown disconnect errors
  }
});
