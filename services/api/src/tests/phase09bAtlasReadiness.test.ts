import { describe, it, expect, beforeEach } from 'vitest';
import {
  envSchema,
  isTlsSecureMongoUri,
  looksLikeProductionUri,
  looksLikeStagingUri,
} from '@autodesk/validation';
import { resolveActiveMongoUri } from '../config/env.js';
import { dbConnection } from '../database/connection.js';
import {
  CORE_COLLECTIONS_FOR_INDEX_AUDIT,
  verifyCoreIndexesNonDestructively,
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
  });

  describe('Phase 09B.5: Non-Destructive All-Collection Index Verification', () => {
    it('creates and verifies indexes non-destructively across all 19 core collections without conflict', async () => {
      expect(CORE_COLLECTIONS_FOR_INDEX_AUDIT.length).toBeGreaterThanOrEqual(17);

      const { indexCounts, conflicts } = await verifyCoreIndexesNonDestructively();
      expect(conflicts).toEqual([]);
      for (const entry of CORE_COLLECTIONS_FOR_INDEX_AUDIT) {
        expect(indexCounts[entry.name]).toBeGreaterThanOrEqual(1);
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
  });
});
