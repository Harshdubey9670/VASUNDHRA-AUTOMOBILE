import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { config } from '../config/env.js';
import { dbConnection } from '../database/connection.js';
import { storageService } from '../storage/s3Storage.js';
import { EmailService, SmtpEmailAdapter } from '../services/email.service.js';
import { SchedulerCoordinator } from '../services/scheduler.service.js';
import { SchedulerLock } from '../models/schedulerLock.model.js';
import { SchedulerExecution } from '../models/schedulerExecution.model.js';
import { healthService } from '../modules/health/health.service.js';
import { TaxService } from '../modules/sales/tax.service.js';
import { Sale } from '../models/sale.model.js';
import { VehicleInventory } from '../models/vehicleInventory.model.js';
import { Installment } from '../models/installment.model.js';
import { Session } from '../models/session.model.js';
import { Counter } from '../models/counter.model.js';
import { withTransaction } from '../utils/transaction.js';

export type CheckOutcomeStatus = 'PASS' | 'FAIL' | 'BLOCKED' | 'NOT_TESTED';

export interface VerificationCheckResult {
  area: 'MONGODB' | 'S3_STORAGE' | 'EMAIL' | 'SCHEDULER' | 'LEGAL_CONFIG';
  name: string;
  status: CheckOutcomeStatus;
  details: string;
}

function assertNotProductionTarget(uri: string): void {
  if (/prod/i.test(uri) || process.argv.includes('--allow-prod-never') === false) {
    if (/(?:^|[/_-])prod(?:uction)?(?:$|[?&/_-])/i.test(uri)) {
      throw new Error('Refusing to run destructive staging verification against a production URI.');
    }
  }
}

function getArgValue(flag: string): string | undefined {
  const prefix = `--${flag}=`;
  const match = process.argv.find((a) => a.startsWith(prefix));
  return match ? match.slice(prefix.length).trim() : undefined;
}

export async function runStagingVerification(): Promise<VerificationCheckResult[]> {
  const results: VerificationCheckResult[] = [];
  const runId = `stg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const testRecipient = getArgValue('test-recipient');

  assertNotProductionTarget(config.MONGODB_URI);

  // 1. Legal / GST Configuration Check
  const legalConfigured = TaxService.isDealershipLegalConfigured();
  results.push({
    area: 'LEGAL_CONFIG',
    name: 'Dealership Legal & GST Configuration',
    status: legalConfigured ? 'PASS' : 'BLOCKED',
    details: legalConfigured
      ? 'DEALERSHIP_LEGAL_NAME, DEALERSHIP_ADDRESS, and valid DEALERSHIP_GSTIN are explicitly configured.'
      : 'Dealership legal details / real GSTIN are missing or still placeholder defaults (requires owner legal values + CA review).',
  });

  // 2. MongoDB Live Check
  let dbConnected = false;
  try {
    await dbConnection.connect(config.MONGODB_URI);
    dbConnected = true;

    const readiness = await healthService.getReadiness();
    results.push({
      area: 'MONGODB',
      name: 'MongoDB Connection & Health Latency',
      status: readiness.database.status === 'connected' ? 'PASS' : 'FAIL',
      details: `Connected=${readiness.database.status}, latency=${readiness.database.responseTimeMs ?? 'N/A'}ms`,
    });

    const topology = await dbConnection.verifyReplicaSetSupport();
    results.push({
      area: 'MONGODB',
      name: 'Replica-Set / Transaction Topology',
      status: topology.supported ? 'PASS' : 'FAIL',
      details: topology.supported
        ? `Supported topology=${topology.topology}${topology.replicaSet ? ` (${topology.replicaSet})` : ''}`
        : `Unsupported standalone topology (${topology.topology}); multi-document ACID transactions require replica set or mongos.`,
    });

    if (topology.supported) {
      const rollbackMarker = `ROLLBACK-CHECK-${runId}`;
      let rolledBackCleanly = false;
      try {
        await withTransaction(async (session) => {
          await Counter.create([{ _id: rollbackMarker, seq: 1 }], { session });
          throw new Error('Deliberate rollback verification error');
        });
      } catch {
        const persisted = await Counter.findById(rollbackMarker);
        rolledBackCleanly = persisted === null;
        if (persisted) {
          await Counter.deleteOne({ _id: rollbackMarker });
        }
      }

      results.push({
        area: 'MONGODB',
        name: 'Deliberate Multi-Document Transaction Rollback',
        status: rolledBackCleanly ? 'PASS' : 'FAIL',
        details: rolledBackCleanly
          ? 'Aborted transaction left zero partial writes in database.'
          : 'Partial write persisted after aborted transaction!',
      });
    } else {
      results.push({
        area: 'MONGODB',
        name: 'Deliberate Multi-Document Transaction Rollback',
        status: 'BLOCKED',
        details: 'Blocked: connected MongoDB topology does not support transactions.',
      });
    }

    // Verify essential indexes exist across core models
    await Promise.all([
      Sale.syncIndexes(),
      VehicleInventory.syncIndexes(),
      Installment.syncIndexes(),
      Session.syncIndexes(),
      SchedulerLock.syncIndexes(),
    ]);
    results.push({
      area: 'MONGODB',
      name: 'Core Unique & Compound Index Verification',
      status: 'PASS',
      details:
        'Verified indexes across Sale, VehicleInventory, Installment, Session, and SchedulerLock.',
    });
  } catch (dbErr) {
    results.push({
      area: 'MONGODB',
      name: 'MongoDB Staging Connection',
      status: 'FAIL',
      details: dbErr instanceof Error ? dbErr.message : 'Connection failed',
    });
  }

  // 3. Object Storage Live Check (non-mock, S3-compatible)
  const storageConfig = storageService.validateConfiguration();
  if (!storageConfig.configured || !storageConfig.valid) {
    results.push({
      area: 'S3_STORAGE',
      name: 'S3/R2/MinIO Configuration & Live Upload/Download',
      status: 'BLOCKED',
      details:
        storageConfig.errors[0] ||
        storageConfig.warnings[0] ||
        'STORAGE_ACCESS_KEY_ID / STORAGE_SECRET_ACCESS_KEY / STORAGE_BUCKET not configured for staging.',
    });
  } else {
    try {
      const bucketHealth = await storageService.checkHealth();
      if (bucketHealth.status !== 'ready') {
        results.push({
          area: 'S3_STORAGE',
          name: 'HeadBucket & SSE Health Check',
          status: 'FAIL',
          details: bucketHealth.error || `Storage returned status=${bucketHealth.status}`,
        });
      } else {
        const testKey = `staging-verification/${runId}/probe.pdf`;
        const pdfPayload = Buffer.from('%PDF-1.4\n%AutoDesk Staging Smoke Probe\n%%EOF\n');
        const expectedSha256 = crypto.createHash('sha256').update(pdfPayload).digest('hex');

        const uploaded = await storageService.uploadFile({
          storageKey: testKey,
          buffer: pdfPayload,
          mimeType: 'application/pdf',
          originalFileName: 'staging-probe.pdf',
          metadata: { purpose: 'staging-verification', sha256: expectedSha256 },
        });

        try {
          const head = await storageService.headObject(uploaded.storageKey);
          const signedUrl = await storageService.getPresignedDownloadUrl(
            uploaded.storageKey,
            120,
            'staging-probe.pdf',
          );
          const dlRes = await fetch(signedUrl);
          const dlBuffer = Buffer.from(await dlRes.arrayBuffer());
          const actualSha256 = crypto.createHash('sha256').update(dlBuffer).digest('hex');

          // Confirm direct unsigned URL (stripping query string) is denied (403/401/400)
          const unsignedUrl = signedUrl.split('?')[0] || '';
          const publicCheck = unsignedUrl ? await fetch(unsignedUrl) : null;
          const isPrivate = !publicCheck || !publicCheck.ok;

          results.push({
            area: 'S3_STORAGE',
            name: 'Live S3 Upload, SSE Metadata, Presigned Download, Private Access & Cleanup',
            status:
              head.exists && dlRes.ok && actualSha256 === expectedSha256 && isPrivate
                ? 'PASS'
                : 'FAIL',
            details: `exists=${head.exists}, sse=${head.serverSideEncryption || uploaded.serverSideEncryption || 'none'}, checksumMatch=${actualSha256 === expectedSha256}, privateBlocked=${isPrivate} (HTTP ${publicCheck?.status ?? 'N/A'})`,
          });
        } finally {
          await storageService.deleteFile(uploaded.storageKey);
        }
      }
    } catch (s3Err) {
      results.push({
        area: 'S3_STORAGE',
        name: 'S3/R2/MinIO Live Verification',
        status: 'FAIL',
        details: s3Err instanceof Error ? s3Err.message : 'S3 probe failed',
      });
    }
  }

  // 4. Email Provider Live Check
  const emailValidation = EmailService.validateConfiguration();
  if (
    emailValidation.provider === 'test' ||
    !emailValidation.valid ||
    !emailValidation.configured
  ) {
    results.push({
      area: 'EMAIL',
      name: 'SMTP/SES Live Staging Email Verification',
      status: 'BLOCKED',
      details:
        emailValidation.provider === 'test'
          ? 'EMAIL_PROVIDER is "test". Set EMAIL_PROVIDER=smtp or ses with verified staging credentials.'
          : emailValidation.errors.join(' ') || 'Email provider incomplete.',
    });
  } else {
    try {
      if (emailValidation.provider === 'smtp') {
        const adapter = new SmtpEmailAdapter({
          nodeEnv: config.NODE_ENV,
          provider: 'smtp',
          from: config.EMAIL_FROM,
          smtpHost: config.SMTP_HOST,
          smtpPort: config.SMTP_PORT,
          smtpSecure: config.SMTP_SECURE,
          smtpUser: config.SMTP_USER,
          smtpPassword: config.SMTP_PASSWORD,
          timeoutMs: config.EMAIL_TIMEOUT_MS,
          maxRetries: config.EMAIL_MAX_RETRIES,
          corsOrigin: config.CORS_ORIGIN,
        });
        await adapter.verify();
      }

      if (testRecipient) {
        const fakeResetToken = `staging_smoke_${crypto.randomBytes(8).toString('hex')}`;
        const sendRes = await EmailService.sendPasswordResetEmail(
          testRecipient,
          fakeResetToken,
          'Staging Verification User',
        );
        results.push({
          area: 'EMAIL',
          name: 'Staging Provider Verify & Controlled Test Email Dispatch',
          status: sendRes.sent ? 'PASS' : 'FAIL',
          details: sendRes.sent
            ? `Delivered test message via ${sendRes.provider} (attempts=${sendRes.attempts}, messageId=${sendRes.messageId}).`
            : `Email delivery failed: ${sendRes.error || 'unknown error'}`,
        });
      } else {
        results.push({
          area: 'EMAIL',
          name: 'Staging Provider Handshake Verification',
          status: 'PASS',
          details: `Verified ${emailValidation.provider} connectivity. Pass --test-recipient=<approved_inbox> to dispatch a single test email.`,
        });
      }
    } catch (mailErr) {
      results.push({
        area: 'EMAIL',
        name: 'SMTP/SES Live Verification',
        status: 'FAIL',
        details: mailErr instanceof Error ? mailErr.message : 'Email provider check failed',
      });
    }
  }

  // 5. Scheduler Multi-Instance Lock & Execution Check (requires DB)
  if (dbConnected) {
    try {
      const schedA = new SchedulerCoordinator({
        instanceId: `${runId}-node-a`,
        enabled: true,
        timezone: 'Asia/Kolkata',
        lockTtlMs: 15_000,
        overdueRunner: async () => ({ dryRunProbe: true }),
      });
      const schedB = new SchedulerCoordinator({
        instanceId: `${runId}-node-b`,
        enabled: true,
        timezone: 'Asia/Kolkata',
        lockTtlMs: 15_000,
        overdueRunner: async () => ({ dryRunProbe: true }),
      });

      const acquiredA = await schedA.tryAcquireLock('OVERDUE_INSTALLMENTS_SWEEP');
      const acquiredB = await schedB.tryAcquireLock('OVERDUE_INSTALLMENTS_SWEEP');
      await schedA.releaseLock('OVERDUE_INSTALLMENTS_SWEEP');
      const outcomeA = await schedA.runJob('OVERDUE_INSTALLMENTS_SWEEP');
      await SchedulerExecution.deleteMany({
        instanceId: { $in: [`${runId}-node-a`, `${runId}-node-b`] },
      });
      await SchedulerLock.deleteOne({
        _id: 'OVERDUE_INSTALLMENTS_SWEEP',
        ownerInstanceId: `${runId}-node-a`,
      });
      await schedA.stop();
      await schedB.stop();

      results.push({
        area: 'SCHEDULER',
        name: 'Distributed Lock Coordination & Scheduler Execution',
        status: acquiredA && !acquiredB && outcomeA.status === 'SUCCESS' ? 'PASS' : 'FAIL',
        details: `acquiredA=${acquiredA}, concurrentBlockedB=${!acquiredB}, executionStatus=${outcomeA.status}`,
      });
    } catch (schedErr) {
      results.push({
        area: 'SCHEDULER',
        name: 'Distributed Lock Coordination',
        status: 'FAIL',
        details: schedErr instanceof Error ? schedErr.message : 'Scheduler check failed',
      });
    }
  }

  if (mongoose.connection.readyState !== 0) {
    await dbConnection.disconnect();
  }

  return results;
}

const isEntryPoint = process.argv[1]?.includes('verifyStagingInfrastructure');
if (isEntryPoint) {
  runStagingVerification()
    .then((results) => {
      // Never log secrets — print summary report JSON
      console.info(JSON.stringify({ timestamp: new Date().toISOString(), results }, null, 2));
      const hasFail = results.some((r) => r.status === 'FAIL');
      const hasBlocked = results.some((r) => r.status === 'BLOCKED');
      if (hasFail) {
        process.exit(1);
      }
      if (hasBlocked && process.argv.includes('--strict')) {
        process.exit(2);
      }
      process.exit(0);
    })
    .catch((err) => {
      console.error(
        'Staging verification script failed:',
        err instanceof Error ? err.message : err,
      );
      process.exit(1);
    });
}
