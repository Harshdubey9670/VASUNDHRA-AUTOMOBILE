import mongoose from 'mongoose';
import { isProduction } from '../config/env.js';

/**
 * Executes a function within a MongoDB session/transaction when replica set is active.
 * In development/test, falls back gracefully if running against standalone mongod.
 * In production, fails fast rather than silently bypassing multi-document transactions.
 */
export async function withTransaction<T>(
  work: (session?: mongoose.ClientSession) => Promise<T>,
): Promise<T> {
  let session: mongoose.ClientSession | undefined;
  try {
    session = await mongoose.startSession();
  } catch (startErr) {
    if (isProduction) {
      throw startErr;
    }
    return await work();
  }

  try {
    let result: T;
    try {
      await session.withTransaction(async () => {
        result = await work(session);
      });
      return result!;
    } catch (txErr) {
      const isStandaloneError =
        txErr instanceof Error &&
        txErr.message.includes(
          'Transaction numbers are only allowed on a replica set member or mongos',
        );

      if (isStandaloneError && !isProduction) {
        return await work();
      }
      throw txErr;
    }
  } finally {
    await session.endSession();
  }
}
