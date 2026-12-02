import mongoose from 'mongoose';

/**
 * Executes a function within a MongoDB session/transaction when replica set is active.
 * Gracefully executes standalone without replica set in development/unit tests.
 */
export async function withTransaction<T>(
  work: (session?: mongoose.ClientSession) => Promise<T>,
): Promise<T> {
  let session: mongoose.ClientSession | undefined;
  try {
    session = await mongoose.startSession();
  } catch {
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
      if (
        txErr instanceof Error &&
        txErr.message.includes(
          'Transaction numbers are only allowed on a replica set member or mongos',
        )
      ) {
        return await work();
      }
      throw txErr;
    }
  } finally {
    await session.endSession();
  }
}
