import argon2 from 'argon2';
import { logger } from '../utils/logger.js';

export class PasswordService {
  /**
   * Hashes a password using Argon2id with memory cost and time cost parameters.
   */
  public static async hashPassword(password: string): Promise<string> {
    try {
      const isTest = process.env.NODE_ENV === 'test';
      return await argon2.hash(password, {
        type: argon2.argon2id,
        memoryCost: isTest ? 4096 : 2 ** 16, // 4 MB in tests for fast execution, 64 MB in production
        timeCost: isTest ? 1 : 3,
        parallelism: 1,
      });
    } catch (error) {
      logger.error('Failed to hash password with Argon2id', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw new Error('Password hashing failed');
    }
  }

  /**
   * Verifies password against hash using constant-time verification.
   */
  public static async verifyPassword(password: string, hash: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch (error) {
      logger.error('Password verification error', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }
}
