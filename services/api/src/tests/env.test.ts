import { describe, it, expect } from 'vitest';
import { envSchema } from '@autodesk/validation';

describe('Environment Variable Validation', () => {
  it('validates a correct environment configuration', () => {
    const validEnv = {
      NODE_ENV: 'development',
      PORT: '5000',
      MONGODB_URI: 'mongodb+srv://admin:pass@cluster.mongodb.net/autodesk',
      JWT_SECRET: 'super_secret_jwt_key_at_least_16_chars',
    };

    const result = envSchema.safeParse(validEnv);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.PORT).toBe(5000);
      expect(result.data.NODE_ENV).toBe('development');
    }
  });

  it('rejects environment when required MONGODB_URI is missing', () => {
    const invalidEnv = {
      NODE_ENV: 'development',
      JWT_SECRET: 'super_secret_jwt_key_at_least_16_chars',
    };

    const result = envSchema.safeParse(invalidEnv);
    expect(result.success).toBe(false);
  });

  it('rejects environment when JWT_SECRET is too short', () => {
    const invalidEnv = {
      MONGODB_URI: 'mongodb://localhost:27017/autodesk',
      JWT_SECRET: 'short',
    };

    const result = envSchema.safeParse(invalidEnv);
    expect(result.success).toBe(false);
  });
});
