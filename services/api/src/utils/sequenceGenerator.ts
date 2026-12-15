import { Counter } from '../models/counter.model.js';

export type SequencePrefix = 'PAY' | 'RCPT' | 'PLAN' | 'INV' | 'SALE';

/**
 * Formats a Date as YYYYMMDD strictly in Asia/Kolkata (IST, UTC+05:30).
 */
export function getIstDatePart(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value || '1970';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  return `${year}${month}${day}`;
}

/**
 * Computes IST start-of-day (00:00:00.000+05:30) and end-of-day (23:59:59.999+05:30)
 * regardless of the host operating system's local timezone.
 */
export function getIstDayBounds(date: Date = new Date()): { startOfDay: Date; endOfDay: Date } {
  const isoDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  return {
    startOfDay: new Date(`${isoDate}T00:00:00.000+05:30`),
    endOfDay: new Date(`${isoDate}T23:59:59.999+05:30`),
  };
}

/**
 * Atomically allocates a monotonically increasing code PREFIX-YYYYMMDD-XXXX
 * using MongoDB findOneAndUpdate + $inc + upsert.
 * Safe against concurrent writes and multi-instance deployments.
 */
export async function allocateNextSequenceCode(
  prefix: SequencePrefix,
  date: Date = new Date(),
): Promise<string> {
  const datePart = getIstDatePart(date);
  const counterKey = `${prefix}-${datePart}`;

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const updated = await Counter.findOneAndUpdate(
        { _id: counterKey },
        { $inc: { seq: 1 } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );
      const seqStr = String(updated!.seq).padStart(4, '0');
      return `${counterKey}-${seqStr}`;
    } catch (err: unknown) {
      const isDupKey =
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code: number }).code === 11000;
      if (!isDupKey || attempt === 4) {
        throw err;
      }
    }
  }

  throw new Error(`Unable to allocate sequence code for ${counterKey}`);
}
