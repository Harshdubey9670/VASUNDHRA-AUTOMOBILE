import { beforeAll, afterAll } from 'vitest';

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.PORT = '5001';
  process.env.MONGODB_URI = 'mongodb://localhost:27017/autodesk_test';
  process.env.JWT_SECRET = 'test_jwt_secret_min_16_characters_needed';
  process.env.LOG_LEVEL = 'error'; // Keep test runs clean
});

afterAll(async () => {
  // Teardown if any
});
