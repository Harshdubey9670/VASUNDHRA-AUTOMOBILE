import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  envSchema,
  isTlsSecureMongoUri,
  looksLikeProductionUri,
  looksLikeStagingUri,
} from '@autodesk/validation';
import { isStaging, loadApiEnvironment, resolveActiveMongoUri } from '../config/env.js';
import { dbConnection } from '../database/connection.js';
import {
  auditCoreIndexesReadOnly,
  CORE_COLLECTIONS_FOR_INDEX_AUDIT,
  verifyCoreIndexesNonDestructively,
  type AuditableCollectionEntry,
} from '../scripts/verifyStagingInfrastructure.js';
import { User } from '../models/user.model.js';
import { VehicleInventory } from '../models/vehicleInventory.model.js';

describe('Phase 09B: MongoDB Atlas Staging Isolation, TLS Enforcement & Index Verification', () => {
  const validProdBase = {
    NODE_ENV: 'production' as const,
    APP_ENV: 'production' as const,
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
