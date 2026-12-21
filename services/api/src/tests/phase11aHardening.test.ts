import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { envSchema, validateCorsOrigins, validateTrustProxyConfig } from '@autodesk/validation';
import { loadApiEnvironment } from '../config/env.js';
import { createApp } from '../app.js';
import { createGlobalApiRateLimiter } from '../middleware/rateLimiter.js';
import {
  assertIsolatedDrillUri,
  evaluateRestoreFinancialReconciliation,
  EXPECTED_CORE_COLLECTION_KEYS,
  verifyCollectionParity,
} from '../scripts/verifyBackupRestoreDrill.js';

describe('Phase 11A: Pre-Staging Environment Hardening & Restore Drill Verification', () => {
  const validProdEnv = {
    NODE_ENV: 'production',
    APP_ENV: 'production',
    CORS_ORIGIN: 'https://dms.sultanpur-auto.example.in',
    MONGODB_URI: 'mongodb+srv://produser:prodpass@prod-cluster.mongodb.net/autodesk_prod',
    JWT_SECRET: 'prod_jwt_signing_key_with_high_entropy_32chars_min_alpha',
    REFRESH_TOKEN_SECRET: 'prod_refresh_signing_key_distinct_high_entropy_32chars',
    COOKIE_SECRET: 'prod_cookie_signing_secret_with_high_entropy_32chars',
    OWNER_BOOTSTRAP_SECRET: 'prod_owner_bootstrap_secret_distinct_32chars_min',
    TRUST_PROXY: '1',
    EMAIL_PROVIDER: 'ses',
    EMAIL_FROM: 'AutoDesk <no-reply@sultanpur-auto.example.in>',
    AWS_SES_REGION: 'ap-south-1',
  };

  describe('1. COOKIE_SECRET & OWNER_BOOTSTRAP_SECRET Production Validation', () => {
    it('enforces >= 32 chars, rejects placeholders/reused secrets, and never prints secret contents', () => {
      expect(envSchema.safeParse(validProdEnv).success).toBe(true);

      const secret31 = 'a'.repeat(31);
      const secret32 = 'a'.repeat(32);

      // 31 chars must fail; 32 chars must pass
      expect(envSchema.safeParse({ ...validProdEnv, COOKIE_SECRET: secret31 }).success).toBe(false);
      expect(
        envSchema.safeParse({ ...validProdEnv, OWNER_BOOTSTRAP_SECRET: secret31 }).success,
      ).toBe(false);
      expect(envSchema.safeParse({ ...validProdEnv, COOKIE_SECRET: secret32 }).success).toBe(true);

      // Placeholders must fail in production
      for (const badMarker of [
        'autodesk_cookie_signing_secret_min_16_chars',
        'autodesk_owner_bootstrap_secret_sultanpur_2026',
        'replace_with_32plus_chars_random_placeholder_val',
        'changeme_production_secret_value_32_characters',
        'my_placeholder_secret_that_is_over_32_characters',
      ]) {
        expect(envSchema.safeParse({ ...validProdEnv, COOKIE_SECRET: badMarker }).success).toBe(
          false,
        );
        expect(
          envSchema.safeParse({ ...validProdEnv, OWNER_BOOTSTRAP_SECRET: badMarker }).success,
        ).toBe(false);
      }

      // Reusing JWT_SECRET or REFRESH_TOKEN_SECRET must fail in production
      expect(
        envSchema.safeParse({ ...validProdEnv, COOKIE_SECRET: validProdEnv.JWT_SECRET }).success,
      ).toBe(false);
      expect(
        envSchema.safeParse({
          ...validProdEnv,
          OWNER_BOOTSTRAP_SECRET: validProdEnv.REFRESH_TOKEN_SECRET,
        }).success,
      ).toBe(false);

      // Error output must never leak secret contents
      const secretSentinel = 'TOP_SECRET_DO_NOT_LEAK_12345';
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        expect(() =>
          loadApiEnvironment(
            {
              ...validProdEnv,
              COOKIE_SECRET: secretSentinel,
            },
            [],
          ),
        ).toThrow(/Invalid environment configuration/i);

        const loggedText = consoleErrorSpy.mock.calls.flat().join(' ');
        expect(loggedText).not.toContain(secretSentinel);
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('preserves existing development defaults without breaking local dev', () => {
      const devResult = envSchema.safeParse({
        NODE_ENV: 'development',
        MONGODB_URI: 'mongodb://localhost:27017/autodesk_dev',
        JWT_SECRET: 'dev_jwt_secret_at_least_16_chars',
      });
      expect(devResult.success).toBe(true);
    });
  });

  describe('2. CORS_ORIGIN Production Validation', () => {
    it('rejects wildcards, localhost, HTTP, paths, credentials, and invalid URLs in production', () => {
      const invalidProductionOrigins = [
        '*',
        'https://*.sultanpur-auto.example.in',
        'http://localhost:5173',
        'https://localhost:5173',
        'https://sub.localhost',
        'http://127.0.0.1:5173',
        'https://127.0.0.1:5173',
        'https://0.0.0.0:5173',
        'https://[::1]:5173',
        'http://staging.sultanpur-auto.example.in',
        'https://staging.sultanpur-auto.example.in/app',
        'https://staging.sultanpur-auto.example.in?foo=bar',
        'https://user:pass@staging.sultanpur-auto.example.in',
        'not-a-valid-url',
        '   ',
      ];

      for (const badOrigin of invalidProductionOrigins) {
        const helperRes = validateCorsOrigins(badOrigin, true);
        expect(helperRes.valid).toBe(false);

        const schemaRes = envSchema.safeParse({
          ...validProdEnv,
          CORS_ORIGIN: badOrigin,
        });
        expect(schemaRes.success).toBe(false);
      }

      // Omitting CORS_ORIGIN in production falls back to http://localhost:5173 -> must fail
      const { CORS_ORIGIN: _omitted, ...withoutCors } = validProdEnv;
      expect(envSchema.safeParse(withoutCors).success).toBe(false);
    });

    it('accepts valid HTTPS staging and production origins', () => {
      const stagingRes = envSchema.safeParse({
        ...validProdEnv,
        APP_ENV: 'staging',
        STAGING_MONGODB_URI:
          'mongodb+srv://stguser:stgpass@stg-cluster.mongodb.net/autodesk_staging',
        CORS_ORIGIN: 'https://staging.sultanpur-auto.example.in',
      });
      expect(stagingRes.success).toBe(true);

      const multiOriginRes = envSchema.safeParse({
        ...validProdEnv,
        CORS_ORIGIN:
          'https://dms.sultanpur-auto.example.in, https://admin.sultanpur-auto.example.in:8443',
      });
      expect(multiOriginRes.success).toBe(true);
    });
  });

  describe('3. TRUST_PROXY Validation & Rate-Limit Client IP Accuracy', () => {
    it('rejects open true, catch-all CIDRs, production false/0, and invalid proxy entries', () => {
      for (const badProxy of [
        'true',
        'TRUE',
        '0.0.0.0/0',
        '::/0',
        'false',
        '0',
        '99',
        'invalid-host',
      ]) {
        expect(validateTrustProxyConfig(badProxy, true).valid).toBe(false);
        expect(envSchema.safeParse({ ...validProdEnv, TRUST_PROXY: badProxy }).success).toBe(false);
      }

      for (const goodProxy of ['1', '2', 'loopback', '127.0.0.1, 10.0.0.0/8']) {
        expect(validateTrustProxyConfig(goodProxy, true).valid).toBe(true);
        expect(envSchema.safeParse({ ...validProdEnv, TRUST_PROXY: goodProxy }).success).toBe(true);
      }
    });

    it('isolates client IP rate limits behind single-hop TRUST_PROXY=1 and resists spoofed leftmost X-Forwarded-For', async () => {
      const app = createApp('1');
      const probeApp = express();
      probeApp.set('trust proxy', app.get('trust proxy'));
      probeApp.use('/probe', createGlobalApiRateLimiter(60_000, 2), (req, res) => {
        res.json({ ip: req.ip });
      });

      // Client A (203.0.113.10) succeeds twice, blocked on 3rd
      const r1 = await request(probeApp).get('/probe').set('X-Forwarded-For', '203.0.113.10');
      expect(r1.status).toBe(200);
      expect(r1.body.ip).toBe('203.0.113.10');

      const r2 = await request(probeApp).get('/probe').set('X-Forwarded-For', '203.0.113.10');
      expect(r2.status).toBe(200);

      // Attacker tries spoofing leftmost IP while still behind same proxy hop -> rightmost IP is still 203.0.113.10 -> blocked 429!
      const r3Spoofed = await request(probeApp)
        .get('/probe')
        .set('X-Forwarded-For', '198.51.100.99, 203.0.113.10');
      expect(r3Spoofed.status).toBe(429);

      // Distinct Client B (203.0.113.11) is NOT blocked by Client A's limit
      const rClientB = await request(probeApp).get('/probe').set('X-Forwarded-For', '203.0.113.11');
      expect(rClientB.status).toBe(200);
      expect(rClientB.body.ip).toBe('203.0.113.11');
    });
  });

  describe('4. Restore Drill Parity, Index & Phase 10 Interest Reconciliation', () => {
    it('enforces isolated drill URI safety and refuses protected staging/production databases', () => {
      expect(() =>
        assertIsolatedDrillUri('mongodb+srv://u:p@cluster.mongodb.net/autodesk_prod'),
      ).toThrow(/protected database/i);
      expect(() =>
        assertIsolatedDrillUri('mongodb+srv://u:p@cluster.mongodb.net/autodesk_staging'),
      ).toThrow(/protected database/i);
      expect(() => assertIsolatedDrillUri('mongodb://localhost:27017/autodesk_dev')).not.toThrow();
    });

    it('verifies all 19 expected core collections and identifies exact affected collection on mismatch', () => {
      expect(EXPECTED_CORE_COLLECTION_KEYS.length).toBe(19);

      const fullCounts: Record<string, number> = {};
      for (const col of EXPECTED_CORE_COLLECTION_KEYS) {
        fullCounts[col] = 2;
      }
      expect(verifyCollectionParity(fullCounts, { ...fullCounts })).toEqual([]);

      // Simulate mismatch in `paymentallocations` and missing `schedulerlocks`
      const brokenRestored = { ...fullCounts, paymentallocations: 1 };
      delete (brokenRestored as Record<string, number | undefined>).schedulerlocks;

      const failures = verifyCollectionParity(fullCounts, brokenRestored);
      expect(failures.map((f) => f.target)).toEqual(['paymentallocations', 'schedulerlocks']);
    });

    it('reconciles both ZERO_INTEREST and FLAT_RATE (financedInterestAmount > 0) sales/plans and pinpoints exact calculation failures', () => {
      const validResult = evaluateRestoreFinancialReconciliation({
        sales: [
          {
            saleCode: 'SALE-Z-1',
            grandTotal: 150000,
            financedInterestAmount: 0,
            amountPaidAtSale: 85000,
            waivedAmount: 40000,
            balanceAmount: 25000,
          },
          {
            saleCode: 'SALE-INT-1',
            grandTotal: 200000,
            financedInterestAmount: 18000,
            amountPaidAtSale: 64000,
            waivedAmount: 0,
            balanceAmount: 154000,
          },
        ],
        plans: [
          {
            planCode: 'PLAN-Z-1',
            saleCode: 'SALE-Z-1',
            interestMethod: 'ZERO_INTEREST',
            principalAmount: 120000,
            totalInterestAmount: 0,
            totalPayableAmount: 120000,
            amountCollected: 55000,
            outstandingAmount: 25000,
            installmentRemainingSum: 25000,
          },
          {
            planCode: 'PLAN-INT-1',
            saleCode: 'SALE-INT-1',
            interestMethod: 'FLAT_RATE',
            principalAmount: 150000,
            totalInterestAmount: 18000,
            totalPayableAmount: 168000,
            amountCollected: 14000,
            outstandingAmount: 154000,
            installmentRemainingSum: 154000,
          },
        ],
        completedPaymentsNetSum: 69000,
        expectedCompletedPaymentsNetSum: 69000,
        reversedPaymentCount: 1,
        expectedReversedPaymentCount: 1,
        financialAuditCount: 2,
        expectedFinancialAuditCount: 2,
        auditLogCount: 1,
        expectedAuditLogCount: 1,
        vaultChecksumsMatch: true,
      });

      expect(validResult.failures).toEqual([]);
      expect(validResult.zeroInterestSaleVerified).toBe(true);
      expect(validResult.interestBearingSaleVerified).toBe(true);
      expect(validResult.saleLiabilityEquationVerified).toBe(true);
      expect(validResult.outstandingMatchesInstallments).toBe(true);
      expect(validResult.waivedDistinctFromCashCollected).toBe(true);
      expect(validResult.totalSaleFinancedInterest).toBe(18000);
      expect(validResult.totalSaleLiability).toBe(368000);

      // Broken Phase 10 financedInterestAmount (e.g. legacy 0-interest balance omitting financedInterestAmount)
      const brokenInterestResult = evaluateRestoreFinancialReconciliation({
        sales: [
          {
            saleCode: 'SALE-INT-BROKEN',
            grandTotal: 200000,
            financedInterestAmount: 0, // Bug: missing plan interest 18000
            amountPaidAtSale: 64000,
            waivedAmount: 0,
            balanceAmount: 136000,
          },
        ],
        plans: [
          {
            planCode: 'PLAN-INT-BROKEN',
            saleCode: 'SALE-INT-BROKEN',
            interestMethod: 'FLAT_RATE',
            principalAmount: 150000,
            totalInterestAmount: 18000,
            totalPayableAmount: 168000,
            amountCollected: 14000,
            outstandingAmount: 154000,
            installmentRemainingSum: 153000, // Also mismatch
          },
        ],
        completedPaymentsNetSum: 14000,
        reversedPaymentCount: 0,
        financialAuditCount: 1,
        auditLogCount: 1,
        vaultChecksumsMatch: true,
      });

      expect(brokenInterestResult.failures.length).toBeGreaterThanOrEqual(2);
      expect(brokenInterestResult.failures.some((f) => f.target === 'sales:SALE-INT-BROKEN')).toBe(
        true,
      );
      expect(
        brokenInterestResult.failures.some((f) => f.target === 'installments:PLAN-INT-BROKEN'),
      ).toBe(true);
    });
  });
});
