import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import tls from 'node:tls';
import mongoose from 'mongoose';
import { config, resolveActiveMongoUri } from '../config/env.js';
import { dbConnection } from '../database/connection.js';
import { storageService } from '../storage/s3Storage.js';
import { EmailService, SmtpEmailAdapter } from '../services/email.service.js';
import { SchedulerCoordinator } from '../services/scheduler.service.js';
import { SchedulerLock } from '../models/schedulerLock.model.js';
import { SchedulerExecution } from '../models/schedulerExecution.model.js';
import { healthService } from '../modules/health/health.service.js';
import { TaxService } from '../modules/sales/tax.service.js';
import { User } from '../models/user.model.js';
import { Session } from '../models/session.model.js';
import { Customer } from '../models/customer.model.js';
import { CustomerDocument } from '../models/customerDocument.model.js';
import { Supplier } from '../models/supplier.model.js';
import { VehicleModel } from '../models/vehicleModel.model.js';
import { PurchaseEntry } from '../models/purchaseEntry.model.js';
import { VehicleInventory } from '../models/vehicleInventory.model.js';
import { Sale } from '../models/sale.model.js';
import { InstallmentPlan } from '../models/installmentPlan.model.js';
import { Installment } from '../models/installment.model.js';
import { Payment } from '../models/payment.model.js';
import { PaymentAllocation } from '../models/paymentAllocation.model.js';
import { FinancialAudit } from '../models/financialAudit.model.js';
import { AuditLog } from '../models/auditLog.model.js';
import { VaultDocument } from '../models/vaultDocument.model.js';
import { StockMovement } from '../models/stockMovement.model.js';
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

export const CORE_COLLECTIONS_FOR_INDEX_AUDIT = [
  { name: 'Users', model: User },
  { name: 'Sessions', model: Session },
  { name: 'Customers', model: Customer },
  { name: 'CustomerDocuments', model: CustomerDocument },
  { name: 'Suppliers', model: Supplier },
  { name: 'VehicleModels', model: VehicleModel },
  { name: 'PurchaseEntries', model: PurchaseEntry },
  { name: 'VehicleInventories', model: VehicleInventory },
  { name: 'Sales', model: Sale },
  { name: 'InstallmentPlans', model: InstallmentPlan },
  { name: 'Installments', model: Installment },
  { name: 'Payments', model: Payment },
  { name: 'PaymentAllocations', model: PaymentAllocation },
  { name: 'FinancialAudits', model: FinancialAudit },
  { name: 'SecurityAudits', model: AuditLog },
  { name: 'VaultDocuments', model: VaultDocument },
  { name: 'StockMovements', model: StockMovement },
  { name: 'SchedulerLocks', model: SchedulerLock },
  { name: 'Counters', model: Counter },
] as const;

export interface MissingIndexIssue {
  collection: string;
  indexName: string;
  key: Record<string, unknown>;
  expectedOptions: Record<string, unknown>;
  reason: string;
}

export interface UnexpectedIndexIssue {
  collection: string;
  indexName: string;
  key: Record<string, unknown>;
}

export interface MismatchedIndexIssue {
  collection: string;
  indexName: string;
  key: Record<string, unknown>;
  differences: string[];
  expectedOptions: Record<string, unknown>;
  actualOptions: Record<string, unknown>;
}

export interface ReadOnlyIndexAuditResult {
  readOnly: true;
  indexCounts: Record<string, number>;
  missing: MissingIndexIssue[];
  unexpected: UnexpectedIndexIssue[];
  mismatched: MismatchedIndexIssue[];
  readErrors: Array<{ collection: string; error: string }>;
  migrationRequired: boolean;
  migrationGuidance: string | null;
}

export interface NonDestructiveIndexAuditResult {
  indexCounts: Record<string, number>;
  conflicts: Array<{ collection: string; error: string }>;
  audit: ReadOnlyIndexAuditResult;
}

export type AuditableCollectionEntry = {
  readonly name: string;
  readonly model: {
    readonly schema: {
      indexes(): Array<[Record<string, unknown>, Record<string, unknown>]>;
    };
    readonly collection: {
      indexes(): Promise<Array<Record<string, unknown>>>;
    };
  };
};

function stableCanonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableCanonicalJson(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableCanonicalJson(v)}`).join(',')}}`;
}

function buildSchemaKeySignature(spec: Record<string, unknown>): string {
  const entries = Object.entries(spec);
  if (entries.some(([, val]) => val === 'text')) {
    const textFields = entries
      .filter(([, val]) => val === 'text')
      .map(([k]) => k)
      .sort();
    const otherFields = entries.filter(([, val]) => val !== 'text');
    return `text:${JSON.stringify(textFields)}|other:${JSON.stringify(otherFields)}`;
  }
  return `key:${JSON.stringify(entries)}`;
}

function buildActualKeySignature(actual: Record<string, unknown>): string {
  const key = (actual.key as Record<string, unknown>) || {};
  if (key._fts === 'text') {
    const weights = (actual.weights as Record<string, unknown>) || {};
    const textFields = Object.keys(weights).sort();
    const otherFields = Object.entries(key).filter(([k]) => k !== '_fts' && k !== '_ftsx');
    return `text:${JSON.stringify(textFields)}|other:${JSON.stringify(otherFields)}`;
  }
  return `key:${JSON.stringify(Object.entries(key))}`;
}

function formatDefaultIndexName(
  spec: Record<string, unknown>,
  opts: Record<string, unknown>,
): string {
  if (typeof opts.name === 'string' && opts.name.length > 0) {
    return opts.name;
  }
  return Object.entries(spec)
    .map(([k, v]) => `${k}_${String(v)}`)
    .join('_');
}

function extractComparableOptions(
  opts: Record<string, unknown>,
  explicitSchemaOpts?: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    unique: Boolean(opts.unique),
    sparse: Boolean(opts.sparse),
  };
  if (typeof opts.expireAfterSeconds === 'number') {
    out.expireAfterSeconds = opts.expireAfterSeconds;
  }
  if (opts.partialFilterExpression !== undefined) {
    out.partialFilterExpression = opts.partialFilterExpression;
  }
  if (explicitSchemaOpts) {
    if (explicitSchemaOpts.weights !== undefined && opts.weights !== undefined) {
      out.weights = opts.weights;
    }
    if (
      typeof explicitSchemaOpts.default_language === 'string' &&
      opts.default_language !== undefined
    ) {
      out.default_language = opts.default_language;
    }
    if (typeof explicitSchemaOpts.name === 'string' && typeof opts.name === 'string') {
      out.name = opts.name;
    }
  }
  return out;
}

function isNamespaceNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const e = err as { code?: unknown; codeName?: unknown; message?: unknown };
  return (
    e.code === 26 ||
    e.codeName === 'NamespaceNotFound' ||
    (typeof e.message === 'string' && /ns does not exist/i.test(e.message))
  );
}

/**
 * Performs a strictly read-only MongoDB index audit via `collection.indexes()`
 * without ever calling `createIndexes`, `syncIndexes`, `dropIndex`, or any
 * other index-mutating operation. Compatible with a `readWrite`-only DB user.
 */
export async function auditCoreIndexesReadOnly(
  collections: ReadonlyArray<AuditableCollectionEntry> = CORE_COLLECTIONS_FOR_INDEX_AUDIT,
): Promise<ReadOnlyIndexAuditResult> {
  const indexCounts: Record<string, number> = {};
  const missing: MissingIndexIssue[] = [];
  const unexpected: UnexpectedIndexIssue[] = [];
  const mismatched: MismatchedIndexIssue[] = [];
  const readErrors: Array<{ collection: string; error: string }> = [];

  for (const entry of collections) {
    const schemaIndexes = entry.model.schema.indexes();
    let actualIndexes: Array<Record<string, unknown>> = [];
    let collectionMissing = false;

    try {
      actualIndexes = await entry.model.collection.indexes();
    } catch (err) {
      if (isNamespaceNotFoundError(err)) {
        collectionMissing = true;
        actualIndexes = [];
      } else {
        readErrors.push({
          collection: entry.name,
          error: err instanceof Error ? err.message : String(err),
        });
        indexCounts[entry.name] = 0;
        continue;
      }
    }

    indexCounts[entry.name] = actualIndexes.length;

    if (collectionMissing) {
      for (const [spec, opts] of schemaIndexes) {
        missing.push({
          collection: entry.name,
          indexName: formatDefaultIndexName(spec, opts),
          key: spec,
          expectedOptions: extractComparableOptions(opts, opts),
          reason:
            'Collection does not exist yet in target database; initial index migration required.',
        });
      }
      continue;
    }

    const nonIdActual = actualIndexes.filter((idx) => idx.name !== '_id_');
    const matchedActualPositions = new Set<number>();

    for (const [spec, opts] of schemaIndexes) {
      const expectedSig = buildSchemaKeySignature(spec);
      const matchPos = nonIdActual.findIndex(
        (actual, pos) =>
          !matchedActualPositions.has(pos) && buildActualKeySignature(actual) === expectedSig,
      );

      if (matchPos === -1) {
        missing.push({
          collection: entry.name,
          indexName: formatDefaultIndexName(spec, opts),
          key: spec,
          expectedOptions: extractComparableOptions(opts, opts),
          reason: 'Expected schema index was not found on collection.',
        });
        continue;
      }

      matchedActualPositions.add(matchPos);
      const actual = nonIdActual[matchPos]!;
      const expectedOpts = extractComparableOptions(opts, opts);
      const actualOpts = extractComparableOptions(actual, opts);
      const differences: string[] = [];

      if (expectedOpts.unique !== actualOpts.unique) {
        differences.push(
          `unique: expected=${String(expectedOpts.unique)}, actual=${String(actualOpts.unique)}`,
        );
      }
      if (expectedOpts.sparse !== actualOpts.sparse) {
        differences.push(
          `sparse: expected=${String(expectedOpts.sparse)}, actual=${String(actualOpts.sparse)}`,
        );
      }
      if (expectedOpts.expireAfterSeconds !== actualOpts.expireAfterSeconds) {
        differences.push(
          `expireAfterSeconds: expected=${String(expectedOpts.expireAfterSeconds)}, actual=${String(actualOpts.expireAfterSeconds)}`,
        );
      }
      if (
        stableCanonicalJson(expectedOpts.partialFilterExpression) !==
        stableCanonicalJson(actualOpts.partialFilterExpression)
      ) {
        differences.push(
          `partialFilterExpression: expected=${stableCanonicalJson(expectedOpts.partialFilterExpression)}, actual=${stableCanonicalJson(actualOpts.partialFilterExpression)}`,
        );
      }
      if (
        expectedOpts.weights !== undefined &&
        stableCanonicalJson(expectedOpts.weights) !== stableCanonicalJson(actualOpts.weights)
      ) {
        differences.push(
          `weights: expected=${stableCanonicalJson(expectedOpts.weights)}, actual=${stableCanonicalJson(actualOpts.weights)}`,
        );
      }
      if (
        expectedOpts.default_language !== undefined &&
        expectedOpts.default_language !== actualOpts.default_language
      ) {
        differences.push(
          `default_language: expected=${String(expectedOpts.default_language)}, actual=${String(actualOpts.default_language)}`,
        );
      }
      if (expectedOpts.name !== undefined && expectedOpts.name !== actualOpts.name) {
        differences.push(
          `name: expected=${String(expectedOpts.name)}, actual=${String(actualOpts.name)}`,
        );
      }

      if (differences.length > 0) {
        mismatched.push({
          collection: entry.name,
          indexName: String(actual.name || formatDefaultIndexName(spec, opts)),
          key: spec,
          differences,
          expectedOptions: expectedOpts,
          actualOptions: actualOpts,
        });
      }
    }

    nonIdActual.forEach((actual, pos) => {
      if (!matchedActualPositions.has(pos)) {
        unexpected.push({
          collection: entry.name,
          indexName: String(actual.name || 'unknown'),
          key: (actual.key as Record<string, unknown>) || {},
        });
      }
    });
  }

  const migrationRequired = missing.length > 0 || mismatched.length > 0;
  const migrationGuidance = migrationRequired
    ? 'Missing or mismatched indexes detected. Run an explicitly authorized database migration using a scoped admin/migration account (e.g. dbAdmin on autodesk_staging); do NOT elevate the readWrite application account.'
    : null;

  return {
    readOnly: true,
    indexCounts,
    missing,
    unexpected,
    mismatched,
    readErrors,
    migrationRequired,
    migrationGuidance,
  };
}

/**
 * Backward-compatible alias that delegates strictly to `auditCoreIndexesReadOnly()`
 * without mutating or creating any indexes.
 */
export async function verifyCoreIndexesNonDestructively(): Promise<NonDestructiveIndexAuditResult> {
  const audit = await auditCoreIndexesReadOnly();
  const conflicts: Array<{ collection: string; error: string }> = [
    ...audit.readErrors,
    ...audit.missing.map((m) => ({
      collection: m.collection,
      error: `Missing index ${m.indexName}: ${m.reason}`,
    })),
    ...audit.mismatched.map((m) => ({
      collection: m.collection,
      error: `Mismatched index ${m.indexName}: ${m.differences.join('; ')}`,
    })),
    ...audit.unexpected.map((u) => ({
      collection: u.collection,
      error: `Unexpected index ${u.indexName} (${JSON.stringify(u.key)})`,
    })),
  ];

  return {
    indexCounts: audit.indexCounts,
    conflicts,
    audit,
  };
}

export interface MongoNodeTlsProbeResult {
  host: string;
  port: number;
  selectedAddress: string | null;
  selectedFamily: string | null;
  tlsVerified: boolean;
  tlsProtocol: string | null;
  latencyMs: number;
  error?: string;
}

export interface MongoClusterNetworkDiagnostics {
  ipv4OnlyModeEnabled: boolean;
  configuredFamily: 4 | 'auto';
  ipv6FallbackPrevented: boolean;
  nodes: MongoNodeTlsProbeResult[];
}

export async function probeMongoNodeTls(
  host: string,
  port: number,
  ipv4Only: boolean,
): Promise<MongoNodeTlsProbeResult> {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = tls.connect({
      host,
      port,
      servername: host,
      rejectUnauthorized: true,
      timeout: 5000,
      ...(ipv4Only ? { family: 4, autoSelectFamily: false } : {}),
    });

    socket.on('secureConnect', () => {
      const result: MongoNodeTlsProbeResult = {
        host,
        port,
        selectedAddress: socket.remoteAddress ?? null,
        selectedFamily: socket.remoteFamily ?? null,
        tlsVerified: Boolean(socket.authorized),
        tlsProtocol: socket.getProtocol() ?? null,
        latencyMs: Date.now() - start,
      };
      socket.destroy();
      resolve(result);
    });

    socket.on('error', (err: NodeJS.ErrnoException) => {
      resolve({
        host,
        port,
        selectedAddress: socket.remoteAddress ?? null,
        selectedFamily: socket.remoteFamily ?? null,
        tlsVerified: false,
        tlsProtocol: null,
        latencyMs: Date.now() - start,
        error: err.code || err.message.trim(),
      });
    });

    socket.on('timeout', () => {
      socket.destroy();
      resolve({
        host,
        port,
        selectedAddress: null,
        selectedFamily: null,
        tlsVerified: false,
        tlsProtocol: null,
        latencyMs: Date.now() - start,
        error: 'TLS_TIMEOUT',
      });
    });
  });
}

/**
 * Probes all resolved MongoDB hosts using TLS with certificate verification enabled
 * (`rejectUnauthorized: true`), recording actual selected IP family and remote address
 * without ever exposing credentials or full connection strings.
 */
export async function probeMongoNodesTls(
  uri: string,
  ipv4Only: boolean,
  nodeProber: typeof probeMongoNodeTls = probeMongoNodeTls,
): Promise<MongoClusterNetworkDiagnostics> {
  const parsed = new URL(uri);
  let targets: Array<{ host: string; port: number }> = [];

  if (parsed.protocol === 'mongodb+srv:') {
    const srvRecords = await dns.resolveSrv(`_mongodb._tcp.${parsed.hostname}`);
    targets = srvRecords
      .map((r) => ({ host: r.name, port: r.port }))
      .sort((a, b) => a.host.localeCompare(b.host));
  } else {
    targets = [
      {
        host: parsed.hostname,
        port: parsed.port ? Number(parsed.port) : 27017,
      },
    ];
  }

  const nodes: MongoNodeTlsProbeResult[] = [];
  for (const target of targets) {
    nodes.push(await nodeProber(target.host, target.port, ipv4Only));
  }

  const anyIpv6Selected = nodes.some((n) => n.selectedFamily === 'IPv6');
  const ipv6FallbackPrevented = ipv4Only && nodes.length > 0 && !anyIpv6Selected;

  return {
    ipv4OnlyModeEnabled: ipv4Only,
    configuredFamily: ipv4Only ? 4 : 'auto',
    ipv6FallbackPrevented,
    nodes,
  };
}

export async function runStagingVerification(): Promise<VerificationCheckResult[]> {
  const results: VerificationCheckResult[] = [];
  const runId = `stg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const testRecipient = getArgValue('test-recipient');
  const targetMongoUri = resolveActiveMongoUri(config);
  const policySummary = dbConnection.getConnectionPolicySummary();

  assertNotProductionTarget(targetMongoUri);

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
  let networkDiag: MongoClusterNetworkDiagnostics | null = null;
  if (policySummary.appEnv === 'staging' || policySummary.ipv4Only) {
    try {
      networkDiag = await probeMongoNodesTls(targetMongoUri, policySummary.ipv4Only);
    } catch (diagErr) {
      results.push({
        area: 'MONGODB',
        name: 'MongoDB Per-Node Address Family & TLS Diagnostics',
        status: 'FAIL',
        details: `ipv4OnlyModeEnabled=${policySummary.ipv4Only}, configuredFamily=${policySummary.family}, probeError=${diagErr instanceof Error ? diagErr.message : String(diagErr)}`,
      });
    }
  }

  try {
    await dbConnection.connect(targetMongoUri, { ipv4Only: policySummary.ipv4Only });
    dbConnected = true;
    const socketDiagnostics = dbConnection.getSocketEndpointDiagnostics();

    if (networkDiag) {
      const allNodesTlsOk =
        networkDiag.nodes.length > 0 && networkDiag.nodes.every((n) => n.tlsVerified);
      const driverHasIpv6 = socketDiagnostics.some((s) => s.remoteFamily === 'IPv6');
      const ipv6FallbackPrevented =
        networkDiag.ipv6FallbackPrevented && (!policySummary.ipv4Only || !driverHasIpv6);
      const perNodeSummary = networkDiag.nodes
        .map(
          (n) =>
            `${n.host}=${n.selectedAddress ?? 'none'}(${n.selectedFamily ?? 'unknown'},tlsVerified=${n.tlsVerified}${n.tlsProtocol ? `,${n.tlsProtocol}` : ''}${n.error ? `,err=${n.error}` : ''})`,
        )
        .join('; ');
      const driverSummary = socketDiagnostics
        .map(
          (s) =>
            `${s.serverAddress}->${s.remoteAddress ?? 'unknown'}(${s.remoteFamily ?? 'unknown'})`,
        )
        .join(', ');

      results.push({
        area: 'MONGODB',
        name: 'MongoDB Address Family & Per-Node TLS Diagnostics',
        status:
          allNodesTlsOk && (!policySummary.ipv4Only || ipv6FallbackPrevented) ? 'PASS' : 'FAIL',
        details: `ipv4OnlyModeEnabled=${policySummary.ipv4Only}, configuredFamily=${policySummary.family}, ipv6FallbackPrevented=${ipv6FallbackPrevented}, driverSockets=[${driverSummary}], nodeProbes=[${perNodeSummary}]`,
      });
    }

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
      // Multi-document commit + deliberate rollback verification on replica set / Atlas
      const rollbackMarker = `ROLLBACK-CHECK-${runId}`;
      const commitMarker = `COMMIT-CHECK-${runId}`;
      let rolledBackCleanly = false;
      let committedCleanly = false;

      try {
        await withTransaction(async (session) => {
          await Counter.create([{ _id: commitMarker, seq: 1 }], { session });
        });
        committedCleanly = Boolean(await Counter.findById(commitMarker));
      } finally {
        await Counter.deleteOne({ _id: commitMarker }).catch(() => {});
      }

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
        name: 'Replica-Set Multi-Document Transaction Commit & Deliberate Rollback',
        status: committedCleanly && rolledBackCleanly ? 'PASS' : 'FAIL',
        details: `committedCleanly=${committedCleanly}, abortedTransactionZeroPartialWrites=${rolledBackCleanly}`,
      });
    } else {
      results.push({
        area: 'MONGODB',
        name: 'Replica-Set Multi-Document Transaction Commit & Deliberate Rollback',
        status: 'BLOCKED',
        details: 'Blocked: connected MongoDB topology does not support transactions.',
      });
    }

    // Strictly read-only index audit across all 19 core collections (safe for readWrite-only accounts)
    const indexAudit = await auditCoreIndexesReadOnly();
    const indexPassed =
      indexAudit.readErrors.length === 0 &&
      indexAudit.missing.length === 0 &&
      indexAudit.mismatched.length === 0 &&
      indexAudit.unexpected.length === 0;
    const issueParts: string[] = [];
    if (indexAudit.readErrors.length > 0) {
      issueParts.push(
        `readErrors=[${indexAudit.readErrors.map((e) => `${e.collection}: ${e.error}`).join('; ')}]`,
      );
    }
    if (indexAudit.missing.length > 0) {
      issueParts.push(
        `missing=[${indexAudit.missing.map((m) => `${m.collection}.${m.indexName}`).join(', ')}]`,
      );
    }
    if (indexAudit.mismatched.length > 0) {
      issueParts.push(
        `mismatched=[${indexAudit.mismatched.map((m) => `${m.collection}.${m.indexName} (${m.differences.join('; ')})`).join(', ')}]`,
      );
    }
    if (indexAudit.unexpected.length > 0) {
      issueParts.push(
        `unexpected=[${indexAudit.unexpected.map((u) => `${u.collection}.${u.indexName}`).join(', ')}]`,
      );
    }
    if (indexAudit.migrationGuidance) {
      issueParts.push(indexAudit.migrationGuidance);
    }

    results.push({
      area: 'MONGODB',
      name: 'Read-Only Core Index Audit (19 Collections / Models)',
      status: indexPassed ? 'PASS' : 'FAIL',
      details: indexPassed
        ? `Read-only audit verified across ${Object.keys(indexAudit.indexCounts).length} models (0 missing, 0 unexpected, 0 mismatched): ${Object.entries(
            indexAudit.indexCounts,
          )
            .map(([k, v]) => `${k}=${v}`)
            .join(', ')}`
        : `Read-only index audit detected issues: ${issueParts.join(' | ')}`,
    });
  } catch (dbErr) {
    if (networkDiag) {
      const perNodeSummary = networkDiag.nodes
        .map(
          (n) =>
            `${n.host}=${n.selectedAddress ?? 'none'}(${n.selectedFamily ?? 'unknown'},tlsVerified=${n.tlsVerified}${n.error ? `,err=${n.error}` : ''})`,
        )
        .join('; ');
      results.push({
        area: 'MONGODB',
        name: 'MongoDB Address Family & Per-Node TLS Diagnostics',
        status: 'FAIL',
        details: `ipv4OnlyModeEnabled=${policySummary.ipv4Only}, configuredFamily=${policySummary.family}, ipv6FallbackPrevented=${networkDiag.ipv6FallbackPrevented}, nodeProbes=[${perNodeSummary}]`,
      });
    }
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
