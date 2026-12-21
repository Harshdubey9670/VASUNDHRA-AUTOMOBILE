import dns from 'node:dns/promises';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  envSchema,
  isTlsSecureMongoUri,
  looksLikeProductionUri,
  looksLikeStagingUri,
} from '@autodesk/validation';
import { isStaging, loadApiEnvironment, resolveActiveMongoUri } from '../config/env.js';
import { dbConnection, resolveMongoConnectOptions } from '../database/connection.js';
import {
  auditCoreIndexesReadOnly,
  CORE_COLLECTIONS_FOR_INDEX_AUDIT,
  probeMongoNodesTls,
  probeMongoNodeTls,
  verifyCoreIndexesNonDestructively,
  type AuditableCollectionEntry,
} from '../scripts/verifyStagingInfrastructure.js';
import { User } from '../models/user.model.js';
import { VehicleInventory } from '../models/vehicleInventory.model.js';

describe('Phase 09B: MongoDB Atlas Staging Isolation, TLS Enforcement & Index Verification', () => {
  const validProdBase = {
    NODE_ENV: 'production' as const,
    APP_ENV: 'production' as const,
    CORS_ORIGIN: 'https://dms.dealership.example.com',
    MONGODB_URI: 'mongodb+srv://produser:prodpass@prod-cluster.mongodb.net/autodesk_prod',
    JWT_SECRET: 'prod_jwt_signing_key_with_high_entropy_32chars_min_alpha',
    REFRESH_TOKEN_SECRET: 'prod_refresh_signing_key_distinct_high_entropy_32chars',
    COOKIE_SECRET: 'prod_cookie_signing_secret_with_high_entropy_32chars',
    OWNER_BOOTSTRAP_SECRET: 'prod_owner_bootstrap_secret_distinct_32chars_min',
    TRUST_PROXY: '1',
    EMAIL_PROVIDER: 'ses' as const,
    EMAIL_FROM: 'AutoDesk <no-reply@dealership.example.com>',
    AWS_SES_REGION: 'ap-south-1',
  };

  beforeEach(async () => {
    await VehicleInventory.deleteMany({});
    await User.deleteMany({});
  });

  describe('Phase 09B.3: Environment Isolation & TLS Validation', () => {
    it('supports STAGING_MONGODB_URI when APP_ENV=staging while isolating staging and production configs', () => {
      const stagingConfig = envSchema.safeParse({
        ...validProdBase,
        APP_ENV: 'staging',
        MONGODB_URI: 'mongodb+srv://unused:unused@placeholder.mongodb.net/autodesk_unused',
        STAGING_MONGODB_URI:
          'mongodb+srv://stguser:stgpass@stg-cluster.mongodb.net/autodesk_staging',
      });
      expect(stagingConfig.success).toBe(true);
      if (stagingConfig.success) {
        expect(resolveActiveMongoUri(stagingConfig.data)).toBe(
          'mongodb+srv://stguser:stgpass@stg-cluster.mongodb.net/autodesk_staging',
        );
      }

      // Production MUST reject connecting to a staging URI or matching STAGING_MONGODB_URI
      const prodUsingStagingUri = envSchema.safeParse({
        ...validProdBase,
        MONGODB_URI: 'mongodb+srv://stguser:stgpass@stg-cluster.mongodb.net/autodesk_staging',
      });
      expect(prodUsingStagingUri.success).toBe(false);

      const prodMatchingStagingVar = envSchema.safeParse({
        ...validProdBase,
        MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/autodesk_main',
        STAGING_MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/autodesk_main',
      });
      expect(prodMatchingStagingVar.success).toBe(false);

      // Staging MUST reject connecting to a production URI
      const stagingUsingProdUri = envSchema.safeParse({
        ...validProdBase,
        APP_ENV: 'staging',
        STAGING_MONGODB_URI:
          'mongodb+srv://produser:prodpass@prod-cluster.mongodb.net/autodesk_prod',
      });
      expect(stagingUsingProdUri.success).toBe(false);

      // Staging MUST enforce database name "autodesk_staging"
      const stagingWrongDb = envSchema.safeParse({
        ...validProdBase,
        APP_ENV: 'staging',
        STAGING_MONGODB_URI: 'mongodb+srv://stguser:stgpass@stg-cluster.mongodb.net/wrong_db',
      });
      expect(stagingWrongDb.success).toBe(false);

      expect(looksLikeStagingUri('mongodb+srv://u:p@host/autodesk_staging')).toBe(true);
      expect(looksLikeProductionUri('mongodb+srv://u:p@host/autodesk_prod')).toBe(true);
    });

    it('enforces TLS certificate verification in staging/production and rejects TLS bypass flags', async () => {
      expect(isTlsSecureMongoUri('mongodb+srv://user:pass@atlas.mongodb.net/autodesk_prod')).toBe(
        true,
      );
      expect(isTlsSecureMongoUri('mongodb://user:pass@host:27017/autodesk_prod?tls=true')).toBe(
        true,
      );
      expect(isTlsSecureMongoUri('mongodb://user:pass@host:27017/autodesk_prod')).toBe(false);
      expect(
        isTlsSecureMongoUri(
          'mongodb+srv://user:pass@atlas.mongodb.net/autodesk_prod?tlsAllowInvalidCertificates=true',
        ),
      ).toBe(false);
      expect(
        isTlsSecureMongoUri(
          'mongodb+srv://user:pass@atlas.mongodb.net/autodesk_prod?tlsInsecure=true',
        ),
      ).toBe(false);
      expect(isTlsSecureMongoUri('mongodb://user:pass@host:27017/autodesk_prod?ssl=false')).toBe(
        false,
      );

      expect(
        envSchema.safeParse({
          ...validProdBase,
          MONGODB_URI:
            'mongodb+srv://produser:prodpass@prod-cluster.mongodb.net/autodesk_prod?tlsAllowInvalidCertificates=true',
        }).success,
      ).toBe(false);

      await expect(
        dbConnection.connect(
          'mongodb+srv://produser:prodpass@prod-cluster.mongodb.net/autodesk_staging?tlsAllowInvalidCertificates=true',
          { enforceTls: true },
        ),
      ).rejects.toThrow(/TLS must remain enabled/i);

      const policy = dbConnection.getConnectionPolicySummary();
      expect(policy.maxPoolSize).toBe(10);
      expect(policy.minPoolSize).toBe(2);
      expect(policy.serverSelectionTimeoutMS).toBe(5000);
      expect(policy.socketTimeoutMS).toBe(45000);
    });

    it('isolates test runs from .env APP_ENV=staging and uses the isolated test database', () => {
      expect(process.env.NODE_ENV).toBe('test');
      expect(process.env.APP_ENV).toBe('test');
      expect(isStaging).toBe(false);
      expect(resolveActiveMongoUri()).toContain('autodesk_test');

      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'autodesk-env-isolation-'));
      try {
        fs.writeFileSync(
          path.join(tmpDir, '.env'),
          [
            'NODE_ENV=development',
            'APP_ENV=staging',
            'MONGODB_URI=mongodb://localhost:27017/autodesk_dev',
            'STAGING_MONGODB_URI=mongodb+srv://u:p@stg.example.mongodb.net/autodesk_staging',
            'JWT_SECRET=env_file_secret_should_not_leak_into_tests',
          ].join('\n'),
          'utf8',
        );

        const isolatedTestEnv: NodeJS.ProcessEnv = { NODE_ENV: 'test' };
        const parsedTest = loadApiEnvironment(isolatedTestEnv, [tmpDir]);

        expect(parsedTest.NODE_ENV).toBe('test');
        expect(parsedTest.APP_ENV).toBe('test');
        expect(parsedTest.MONGODB_URI).toBe('mongodb://localhost:27017/autodesk_test');
        expect(resolveActiveMongoUri(parsedTest)).toBe('mongodb://localhost:27017/autodesk_test');
        expect(parsedTest.STAGING_MONGODB_URI).toBeUndefined();

        // Staging validation remains strictly enforced outside NODE_ENV=test
        const stagingEnv: NodeJS.ProcessEnv = { NODE_ENV: 'development' };
        const parsedStaging = loadApiEnvironment(stagingEnv, [tmpDir]);
        expect(parsedStaging.APP_ENV).toBe('staging');
        expect(resolveActiveMongoUri(parsedStaging)).toBe(
          'mongodb+srv://u:p@stg.example.mongodb.net/autodesk_staging',
        );
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('enables IPv4-only family=4 and autoSelectFamily=false strictly for APP_ENV=staging while preserving TLS and production defaults', async () => {
      // 1. Allowed only when APP_ENV=staging and NODE_ENV !== test
      const stagingIpv4Env = envSchema.safeParse({
        NODE_ENV: 'development',
        APP_ENV: 'staging',
        MONGODB_URI: 'mongodb://localhost:27017/autodesk_dev',
        STAGING_MONGODB_URI:
          'mongodb+srv://stguser:stgpass@stg-cluster.mongodb.net/autodesk_staging',
        STAGING_MONGO_IPV4_ONLY: 'true',
        JWT_SECRET: 'dev_jwt_secret_at_least_16_chars_long',
      });
      expect(stagingIpv4Env.success).toBe(true);
      if (stagingIpv4Env.success) {
        expect(stagingIpv4Env.data.STAGING_MONGO_IPV4_ONLY).toBe(true);
        const opts = resolveMongoConnectOptions(stagingIpv4Env.data);
        expect(opts.family).toBe(4);
        expect(opts.autoSelectFamily).toBe(false);
        expect(opts.tls).toBe(true);
        expect(opts.tlsAllowInvalidCertificates).toBe(false);
      }

      // 2. Default production configuration remains completely unchanged
      const defaultProd = envSchema.safeParse(validProdBase);
      expect(defaultProd.success).toBe(true);
      if (defaultProd.success) {
        expect(defaultProd.data.STAGING_MONGO_IPV4_ONLY).toBe(false);
        const prodOpts = resolveMongoConnectOptions(defaultProd.data);
        expect(prodOpts.family).toBeUndefined();
        expect(prodOpts.autoSelectFamily).toBeUndefined();
        expect(prodOpts.tls).toBe(true);
        expect(prodOpts.tlsAllowInvalidCertificates).toBe(false);
      }

      // 3. Production rejects staging-only IPv4 configuration
      const prodWithStagingIpv4 = envSchema.safeParse({
        ...validProdBase,
        STAGING_MONGO_IPV4_ONLY: 'true',
      });
      expect(prodWithStagingIpv4.success).toBe(false);
      expect(() =>
        resolveMongoConnectOptions({
          NODE_ENV: 'production',
          APP_ENV: 'production',
          STAGING_MONGO_IPV4_ONLY: true,
        }),
      ).toThrow(/STAGING_MONGO_IPV4_ONLY/i);

      // 4. Test environment rejects staging-only IPv4 configuration and ignores .env flag
      expect(
        envSchema.safeParse({
          NODE_ENV: 'test',
          APP_ENV: 'test',
          MONGODB_URI: 'mongodb://localhost:27017/autodesk_test',
          JWT_SECRET: 'test_jwt_secret_min_16_characters_needed',
          STAGING_MONGO_IPV4_ONLY: 'true',
        }).success,
      ).toBe(false);

      expect(
        envSchema.safeParse({
          NODE_ENV: 'test',
          APP_ENV: 'staging',
          MONGODB_URI: 'mongodb://localhost:27017/autodesk_test',
          STAGING_MONGODB_URI:
            'mongodb+srv://stguser:stgpass@stg-cluster.mongodb.net/autodesk_staging',
          STAGING_MONGO_IPV4_ONLY: 'true',
          JWT_SECRET: 'test_jwt_secret_min_16_characters_needed',
        }).success,
      ).toBe(false);

      expect(() =>
        resolveMongoConnectOptions({
          NODE_ENV: 'test',
          APP_ENV: 'test',
          STAGING_MONGO_IPV4_ONLY: true,
        }),
      ).toThrow(/STAGING_MONGO_IPV4_ONLY/i);

      await expect(
        dbConnection.connect('mongodb+srv://u:p@stg.example.mongodb.net/autodesk_staging', {
          ipv4Only: true,
        }),
      ).rejects.toThrow(/STAGING_MONGO_IPV4_ONLY/i);

      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'autodesk-ipv4-isolation-'));
      try {
        fs.writeFileSync(
          path.join(tmpDir, '.env'),
          'APP_ENV=staging\nSTAGING_MONGO_IPV4_ONLY=true\nMONGODB_URI=mongodb://localhost:27017/autodesk_dev\n',
          'utf8',
        );
        const parsedTest = loadApiEnvironment({ NODE_ENV: 'test' }, [tmpDir]);
        expect(parsedTest.STAGING_MONGO_IPV4_ONLY).toBe(false);
        expect(parsedTest.APP_ENV).toBe('test');
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('probes all SRV shard nodes with TLS verification enabled and verifies IPv6 fallback prevention in IPv4-only mode', async () => {
      const capturedTlsCalls: Array<Record<string, unknown>> = [];
      const tlsSpy = vi.spyOn(tls, 'connect').mockImplementation(((opts: tls.ConnectionOptions) => {
        capturedTlsCalls.push(opts as unknown as Record<string, unknown>);
        const fakeSocket = new EventEmitter() as tls.TLSSocket;
        Object.assign(fakeSocket, {
          remoteAddress: '159.41.192.59',
          remoteFamily: 'IPv4',
          authorized: true,
          getProtocol: () => 'TLSv1.3',
          destroy: vi.fn(),
        });
        queueMicrotask(() => fakeSocket.emit('secureConnect'));
        return fakeSocket;
      }) as typeof tls.connect);

      const srvSpy = vi.spyOn(dns, 'resolveSrv').mockResolvedValue([
        { name: 'shard-00-00.example.mongodb.net', port: 27017, priority: 0, weight: 0 },
        { name: 'shard-00-01.example.mongodb.net', port: 27017, priority: 0, weight: 0 },
        { name: 'shard-00-02.example.mongodb.net', port: 27017, priority: 0, weight: 0 },
      ]);

      try {
        const diag = await probeMongoNodesTls(
          'mongodb+srv://stguser:stgpass@stg-cluster.example.mongodb.net/autodesk_staging',
          true,
          probeMongoNodeTls,
        );

        expect(diag.ipv4OnlyModeEnabled).toBe(true);
        expect(diag.configuredFamily).toBe(4);
        expect(diag.ipv6FallbackPrevented).toBe(true);
        expect(diag.nodes).toHaveLength(3);
        expect(diag.nodes.every((n) => n.selectedFamily === 'IPv4' && n.tlsVerified)).toBe(true);
        expect(capturedTlsCalls).toHaveLength(3);
        for (const call of capturedTlsCalls) {
          expect(call.family).toBe(4);
          expect(call.autoSelectFamily).toBe(false);
          expect(call.rejectUnauthorized).toBe(true);
        }

        // Verify ipv6FallbackPrevented becomes false if any node still resolves via IPv6
        const driftDiag = await probeMongoNodesTls(
          'mongodb+srv://stguser:stgpass@stg-cluster.example.mongodb.net/autodesk_staging',
          true,
          async (host, port) => ({
            host,
            port,
            selectedAddress: '64:ff9b::9f29:c03b',
            selectedFamily: 'IPv6',
            tlsVerified: false,
            tlsProtocol: null,
            latencyMs: 100,
            error: 'ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR',
          }),
        );
        expect(driftDiag.ipv6FallbackPrevented).toBe(false);
      } finally {
        tlsSpy.mockRestore();
        srvSpy.mockRestore();
      }
    });
  });

  describe('Phase 09B.5: Strictly Read-Only All-Collection Index Audit', () => {
    it('audits indexes across all 19 core collections read-only without calling createIndexes or syncIndexes', async () => {
      expect(CORE_COLLECTIONS_FOR_INDEX_AUDIT.length).toBe(19);

      // Simulate pre-existing schema migration in test DB before running the read-only audit
      for (const entry of CORE_COLLECTIONS_FOR_INDEX_AUDIT) {
        await entry.model.createIndexes();
      }

      const mutationSpies = CORE_COLLECTIONS_FOR_INDEX_AUDIT.flatMap((entry) => [
        vi.spyOn(entry.model, 'createIndexes'),
        vi.spyOn(entry.model, 'syncIndexes'),
        vi.spyOn(entry.model, 'ensureIndexes'),
        vi.spyOn(entry.model.collection, 'createIndex'),
        vi.spyOn(entry.model.collection, 'dropIndex'),
        vi.spyOn(entry.model.collection, 'dropIndexes'),
      ]);

      try {
        const audit = await auditCoreIndexesReadOnly();
        expect(audit.readOnly).toBe(true);
        expect(audit.readErrors).toEqual([]);
        expect(audit.missing).toEqual([]);
        expect(audit.unexpected).toEqual([]);
        expect(audit.mismatched).toEqual([]);
        expect(audit.migrationRequired).toBe(false);
        expect(audit.migrationGuidance).toBeNull();

        for (const entry of CORE_COLLECTIONS_FOR_INDEX_AUDIT) {
          expect(audit.indexCounts[entry.name]).toBeGreaterThanOrEqual(1);
        }

        const compat = await verifyCoreIndexesNonDestructively();
        expect(compat.conflicts).toEqual([]);

        for (const spy of mutationSpies) {
          expect(spy).not.toHaveBeenCalled();
        }
      } finally {
        mutationSpies.forEach((spy) => spy.mockRestore());
      }

      // Verify partial unique indexes on VehicleInventory allow multiple units missing engineNumber (E-Rickshaws)
      // while strictly rejecting duplicate non-empty engineNumber values
      const ownerId = (
        await User.create({
          name: 'Idx Admin',
          email: 'idx.admin@autodesk.in',
          phone: '9876509988',
          passwordHash: 'hashed_placeholder_value_for_test',
          role: 'ADMIN',
          status: 'ACTIVE',
        })
      )._id;

      await VehicleInventory.create({
        vehicleCode: 'VEH-IDX-01',
        vehicleModelId: ownerId,
        supplierId: ownerId,
        chassisNumber: 'CHSIDX001',
        colour: 'Red',
        purchaseDate: new Date(),
        purchasePrice: 100000,
        landedCost: 100000,
        currentStatus: 'IN_STOCK',
        receivedBy: ownerId,
        createdBy: ownerId,
      });

      await VehicleInventory.create({
        vehicleCode: 'VEH-IDX-02',
        vehicleModelId: ownerId,
        supplierId: ownerId,
        chassisNumber: 'CHSIDX002',
        colour: 'Blue',
        purchaseDate: new Date(),
        purchasePrice: 100000,
        landedCost: 100000,
        currentStatus: 'IN_STOCK',
        receivedBy: ownerId,
        createdBy: ownerId,
      });

      await VehicleInventory.create({
        vehicleCode: 'VEH-IDX-03',
        vehicleModelId: ownerId,
        supplierId: ownerId,
        chassisNumber: 'CHSIDX003',
        engineNumber: 'ENGUNIQUE777',
        colour: 'Yellow',
        purchaseDate: new Date(),
        purchasePrice: 100000,
        landedCost: 100000,
        currentStatus: 'IN_STOCK',
        receivedBy: ownerId,
        createdBy: ownerId,
      });

      await expect(
        VehicleInventory.create({
          vehicleCode: 'VEH-IDX-04',
          vehicleModelId: ownerId,
          supplierId: ownerId,
          chassisNumber: 'CHSIDX004',
          engineNumber: 'ENGUNIQUE777',
          colour: 'Green',
          purchaseDate: new Date(),
          purchasePrice: 100000,
          landedCost: 100000,
          currentStatus: 'IN_STOCK',
          receivedBy: ownerId,
          createdBy: ownerId,
        }),
      ).rejects.toMatchObject({ code: 11000 });
    });

    it('detects missing, unexpected, mismatched indexes and missing collections without mutating indexes', async () => {
      const mockEntries: AuditableCollectionEntry[] = [
        {
          name: 'DriftCollection',
          model: {
            schema: {
              indexes: () => [
                [{ email: 1 }, { unique: true }],
                [{ phone: 1 }, {}],
              ],
            },
            collection: {
              indexes: async () => [
                { name: '_id_', key: { _id: 1 } },
                // email_1 is missing unique: true (mismatched)
                { name: 'email_1', key: { email: 1 }, unique: false },
                // phone_1 is missing entirely
                // stray_1 is unexpected
                { name: 'stray_1', key: { strayField: 1 } },
              ],
            },
          },
        },
        {
          name: 'UninitializedCollection',
          model: {
            schema: {
              indexes: () => [[{ code: 1 }, { unique: true }]],
            },
            collection: {
              indexes: async () => {
                const err = Object.assign(new Error('ns does not exist'), {
                  code: 26,
                  codeName: 'NamespaceNotFound',
                });
                throw err;
              },
            },
          },
        },
      ];

      const audit = await auditCoreIndexesReadOnly(mockEntries);

      expect(audit.readOnly).toBe(true);
      expect(audit.readErrors).toEqual([]);
      expect(audit.missing).toHaveLength(2);
      expect(audit.missing.map((m) => `${m.collection}.${m.indexName}`)).toEqual([
        'DriftCollection.phone_1',
        'UninitializedCollection.code_1',
      ]);
      expect(audit.unexpected).toEqual([
        {
          collection: 'DriftCollection',
          indexName: 'stray_1',
          key: { strayField: 1 },
        },
      ]);
      expect(audit.mismatched).toHaveLength(1);
      expect(audit.mismatched[0]).toMatchObject({
        collection: 'DriftCollection',
        indexName: 'email_1',
      });
      expect(audit.mismatched[0]?.differences[0]).toContain('unique');
      expect(audit.migrationRequired).toBe(true);
      expect(audit.migrationGuidance).toContain('readWrite');
    });
  });
});
