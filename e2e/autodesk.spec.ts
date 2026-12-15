import { test, expect, request as playwrightRequest } from '@playwright/test';
import mongoose from 'mongoose';
import fs from 'fs';

const E2E_DB_URI = 'mongodb://localhost:27017/autodesk_e2e';
const BOOTSTRAP_SECRET = 'autodesk_owner_bootstrap_secret_sultanpur_2026';

test.describe.serial('AutoDesk DMS Full Browser E2E Suite (Modules 01–05)', () => {
  test.beforeAll(async () => {
    const conn = await mongoose.connect(E2E_DB_URI);
    await conn.connection.db?.dropDatabase();
    await mongoose.disconnect();
  });

  test('1. First owner bootstrap, login, cookie persistence across reload, and transparent token refresh', async ({
    page,
    context,
  }) => {
    // Visit app unauthenticated -> clicking Staff Sign In opens login view
    await page.goto('/');
    await expect(page.getByText('Sultanpur Branch Foundation Layer')).toBeVisible();
    await page.getByRole('button', { name: 'Staff Sign In' }).click();

    // Navigate to First Owner Setup and initialize dealership owner
    await page.getByText('Run First Owner Setup').click();
    await page.getByPlaceholder('e.g. Ramesh Kumar Verma').fill('Ramesh Kumar Verma');
    await page.getByPlaceholder('owner@autodesk-sultanpur.in').fill('owner@autodesk-sultanpur.in');
    await page.getByPlaceholder('9876543210').fill('9876543210');
    await page
      .getByPlaceholder('At least 8 chars with mixed case, digit & symbol')
      .fill('OwnerPass@2026!');
    await page.getByPlaceholder('Configured OWNER_BOOTSTRAP_SECRET').fill(BOOTSTRAP_SECRET);
    await page.getByRole('button', { name: /Initialize First Owner/i }).click();

    await expect(page.getByText('Dealership Owner Initialized!')).toBeVisible();

    // Proceed to Login and verify invalid password rejection
    await page.getByRole('button', { name: /Login|Sign In/i }).click();
    await page
      .getByPlaceholder('e.g. staff@autodesk-sultanpur.in')
      .fill('owner@autodesk-sultanpur.in');
    await page.getByPlaceholder('••••••••••••').fill('WrongPass123!');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(page.getByText('Invalid email or password.')).toBeVisible();

    // Valid Owner login
    await page.getByPlaceholder('••••••••••••').fill('OwnerPass@2026!');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(page.getByText('Ramesh Kumar Verma')).toBeVisible();

    // Reload page -> verify session restores seamlessly via HttpOnly cookies (no localStorage token!)
    const storedAccessToken = await page.evaluate(() => window.localStorage.getItem('accessToken'));
    expect(storedAccessToken).toBeNull();

    await page.reload();
    await expect(page.getByText('Ramesh Kumar Verma')).toBeVisible();

    // Simulate expired/missing accessToken cookie while refresh cookie remains valid ->
    // verify transparent single-flight refresh restores access to protected endpoint!
    await context.clearCookies({ name: 'accessToken' });
    await page.getByRole('button', { name: /Customers & KYC/i }).click();
    await expect(page.getByRole('heading', { name: /Customer Registry/i })).toBeVisible();
  });

  test('2. Customer registration, Sidebar active-state fix, and Customer Detail real sales integration', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Staff Sign In' }).click();
    await page
      .getByPlaceholder('e.g. staff@autodesk-sultanpur.in')
      .fill('owner@autodesk-sultanpur.in');
    await page.getByPlaceholder('••••••••••••').fill('OwnerPass@2026!');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(page.getByText('Ramesh Kumar Verma')).toBeVisible();

    await page.getByRole('button', { name: /Customers & KYC/i }).click();
    await expect(page.getByRole('heading', { name: /Customer Registry/i })).toBeVisible();

    // Register a new customer
    await page.getByRole('button', { name: /Register Customer/i }).click();
    await page.getByPlaceholder('e.g. Ramesh Chandra Verma').fill('Suresh Pratap Singh');
    await page.getByPlaceholder('10 digits (e.g. 9876543210)').fill('9123456780');
    await page.getByPlaceholder('6 digits (e.g. 228001)').fill('228001');
    await page.getByRole('button', { name: /Complete Registration/i }).click();

    await expect(page.getByText('Suresh Pratap Singh', { exact: true })).toBeVisible();

    // Open Customer Detail Page
    await page.getByText('Suresh Pratap Singh', { exact: true }).click();
    await expect(page.getByText('Dealership Sales, Financing & Payment Ledger')).toBeVisible();
    await expect(page.getByText('0 Sales')).toBeVisible();

    // Regression check (Phase B.1): ONLY Customers & KYC should have active brand highlight in Sidebar
    const salesSidebarBtn = page
      .locator('aside')
      .getByRole('button', { name: /Sales & Invoices/i });
    await expect(salesSidebarBtn).not.toHaveClass(/bg-brand-50/);
    const customersSidebarBtn = page
      .locator('aside')
      .getByRole('button', { name: /Customers & KYC/i });
    await expect(customersSidebarBtn).toHaveClass(/bg-brand-50/);
  });

  test('3. Inventory operations, Installment Sale creation, Invoice PDF download, Financing Plan selector, EMI collection, Receipt PDF, Vault, Security Audit, and Staff/Manager RBAC', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Staff Sign In' }).click();
    await page
      .getByPlaceholder('e.g. staff@autodesk-sultanpur.in')
      .fill('owner@autodesk-sultanpur.in');
    await page.getByPlaceholder('••••••••••••').fill('OwnerPass@2026!');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(page.getByText('Ramesh Kumar Verma')).toBeVisible();

    // A. Add Supplier (Module 03)
    await page.getByRole('button', { name: /Suppliers & Dist\./i }).click();
    await page.getByRole('button', { name: /Add Supplier/i }).click();
    await page
      .getByPlaceholder('e.g. Awadh Motors & Distributors')
      .fill('Sultanpur EV Distributors');
    await page.getByPlaceholder('Full name of representative').fill('Manoj Tiwari');
    await page.getByPlaceholder('10-digit Indian Mobile').fill('9988776655');
    await page
      .getByPlaceholder('Street address, industrial area, or landmark')
      .fill('Plot 14, Sultanpur Industrial Area');
    await page.getByRole('button', { name: /Register Supplier/i }).click();
    await expect(page.getByText('Sultanpur EV Distributors')).toBeVisible();

    // B. Add Vehicle Model (Module 03 - E-Rickshaw)
    await page.getByRole('button', { name: /Vehicle Catalogue/i }).click();
    await page.getByRole('button', { name: /Add Vehicle Model/i }).click();
    const modelForm = page.locator('form').filter({ hasText: 'Save Vehicle Model' });
    await modelForm.locator('select').first().selectOption('E_RICKSHAW');
    await modelForm.getByPlaceholder('e.g. Bajaj, Piaggio, TVS, Yatri, Mayuri').fill('Yatri');
    await modelForm.getByPlaceholder('e.g. Compact RE, Ape City, Super L5').fill('Super Deluxe');
    await modelForm
      .getByPlaceholder('e.g. CNG 4S, Lithium 100Ah, Lead-Acid 120Ah')
      .fill('Lithium 100Ah');
    await modelForm.getByRole('button', { name: /Save Vehicle Model/i }).click();
    await expect(page.getByText('Yatri', { exact: false }).first()).toBeVisible();

    // C. Direct Stock Intake (Module 03)
    await page.getByRole('button', { name: /Rickshaw Inventory/i }).click();
    await page.getByRole('button', { name: /Direct Stock Intake/i }).click();
    await page.getByPlaceholder('e.g. MD2A22AY4NC99124').fill('E2ECHS99887711');
    await page.getByPlaceholder('e.g. MTR-48V-9912').fill('E2EMTR99887711');
    await page.getByRole('button', { name: /Add Vehicle to Inventory/i }).click();
    await expect(page.getByText('E2ECHS99887711')).toBeVisible();

    // D. Create Installment Sale & Confirm with Invoice PDF Download (Module 04)
    await page.getByRole('button', { name: /Sales & Invoices/i }).click();
    await page.getByRole('button', { name: /New Vehicle Sale/i }).click();

    // Step 1: Search & Select Customer
    await page
      .getByPlaceholder('Search by customer name, mobile number, or customer code...')
      .fill('Suresh');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page
      .locator('div.cursor-pointer')
      .filter({ hasText: 'Suresh Pratap Singh' })
      .first()
      .click();
    await page.getByRole('button', { name: /Next: Select Vehicle/i }).click();

    // Step 2: Select Vehicle
    await page.getByText('E2ECHS99887711').click();
    await page.getByRole('button', { name: /Next: GST Pricing/i }).click();

    // Step 3: Pricing & Tax -> proceed
    await page.getByRole('button', { name: /Next: Payment Plan/i }).click();

    // Step 4: Choose Down Payment + Installments
    await page.getByText('Down Payment + Installments').click();
    await page.getByRole('button', { name: /Next: Review Sale/i }).click();

    // Step 5: Save Sale Draft
    await page.getByRole('button', { name: /Save Sale as Draft/i }).click();
    await expect(page.getByRole('button', { name: /Confirm Sale & Issue Invoice/i })).toBeVisible();

    // Confirm Sale
    await page.getByRole('button', { name: /Confirm Sale & Issue Invoice/i }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Confirm Sale & Generate Invoice/i })
      .click();

    // Wait for Download Tax Invoice PDF button & verify actual PDF download (Phase A.6)
    const downloadInvoiceBtn = page.getByRole('button', { name: /Download Tax Invoice PDF/i });
    await expect(downloadInvoiceBtn).toBeVisible();
    const invoiceDownloadPromise = page.waitForEvent('download');
    await downloadInvoiceBtn.click();
    const invoiceDownload = await invoiceDownloadPromise;
    expect(invoiceDownload.suggestedFilename()).toMatch(/\.pdf$/i);
    const invoicePath = await invoiceDownload.path();
    expect(invoicePath).toBeTruthy();
    if (invoicePath) {
      const header = fs.readFileSync(invoicePath).subarray(0, 4).toString();
      expect(header).toBe('%PDF');
    }

    // E. Create Financing Plan using Searchable Selector (Phase B.2) & Collect Payment + Receipt PDF (Module 05)
    await page.getByRole('button', { name: /Financing Plans/i }).click();
    await page.getByRole('button', { name: /New Financing Plan/i }).click();

    // Pick eligible confirmed sale from searchable selector (NOT manual ObjectId entry!)
    await expect(page.getByText(/Suresh Pratap Singh/)).toBeVisible();
    await page
      .getByRole('dialog')
      .getByText(/Suresh Pratap Singh/)
      .first()
      .click();
    await page.getByRole('button', { name: /Create & Activate Plan/i }).click();

    // Plan detail opens with installment schedule -> Collect EMI Payment
    await expect(page.getByText(/Installment Repayment Schedule/i)).toBeVisible();
    await page.getByRole('button', { name: /Collect Payment/i }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Collect ₹/i })
      .click();

    // Verify receipt appears and Download Payment Receipt PDF works (Phase A.7)
    await page.getByRole('button', { name: /Payment Receipts/i }).click();
    const receiptBtn = page.getByTitle('Download A4 Receipt PDF').first();
    await expect(receiptBtn).toBeVisible();
    const receiptDownloadPromise = page.waitForEvent('download');
    await receiptBtn.click();
    const receiptDownload = await receiptDownloadPromise;
    expect(receiptDownload.suggestedFilename()).toMatch(/RCPT-.*\.pdf$/i);
    const receiptPath = await receiptDownload.path();
    expect(receiptPath).toBeTruthy();
    if (receiptPath) {
      const header = fs.readFileSync(receiptPath).subarray(0, 4).toString();
      expect(header).toBe('%PDF');
    }

    // F. Verify CustomerDetailPage shows live Sales, EMI Plan & Receipt (Phase B.3)
    await page.getByRole('button', { name: /Customers & KYC/i }).click();
    await page.getByText('Suresh Pratap Singh', { exact: true }).click();
    await expect(page.getByText('1 Sales')).toBeVisible();
    await expect(page.getByText('1 EMI Plans')).toBeVisible();
    await expect(page.getByText('1 Payments')).toBeVisible();

    // F2. Module 06B: Encrypted Document Vault Upload, Review, Archive & Restore (ADMIN)
    await page
      .locator('aside')
      .getByRole('button', { name: /Encrypted S3 Vault/i })
      .click();
    await expect(page.getByText('Encrypted Document Vault')).toBeVisible();

    await page.getByRole('button', { name: /Upload Document/i }).click();
    const uploadDialog = page.getByRole('dialog');
    await uploadDialog.locator('input[type="file"]').setInputFiles({
      name: 'sultanpur-trade-license.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
    });
    await uploadDialog.getByPlaceholder('e.g. Trade Certificate 2026').fill('Trade Permit 2026');
    await uploadDialog.getByRole('button', { name: /Encrypt & Upload/i }).click();
    await expect(page.getByText('sultanpur-trade-license.pdf').first()).toBeVisible();

    // Approve document as ADMIN
    await page
      .getByRole('button', { name: /Review DOC-/i })
      .first()
      .click();
    const reviewDialog = page.getByRole('dialog');
    await reviewDialog.getByRole('button', { name: /Save Decision/i }).click();
    await expect(page.getByText(/marked as APPROVED/i)).toBeVisible();

    // Archive and Restore cycle
    await page
      .getByRole('button', { name: /Archive DOC-/i })
      .first()
      .click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Confirm Archive/i })
      .click();
    await expect(page.getByText(/archived\./i)).toBeVisible();

    await page.locator('#vault-archive-filter').selectOption('ARCHIVED');
    await expect(page.getByText('sultanpur-trade-license.pdf').first()).toBeVisible();
    await page
      .getByRole('button', { name: /Restore DOC-/i })
      .first()
      .click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Confirm Restore/i })
      .click();
    await expect(page.getByText(/restored from archive/i)).toBeVisible();
    await page.locator('#vault-archive-filter').selectOption('ACTIVE');
    await expect(page.getByText('sultanpur-trade-license.pdf').first()).toBeVisible();

    // F3. Module 06C: Security Audit Dashboard, Filters, Details Modal & CSV Export (ADMIN)
    await page
      .locator('aside')
      .getByRole('button', { name: /Security Audit/i })
      .click();
    await expect(page.getByText('Security Audit Logs')).toBeVisible();
    await expect(page.getByText('Total Events')).toBeVisible();
    await expect(page.getByText('Failed Logins')).toBeVisible();
    await expect(page.getByText('Security Alerts')).toBeVisible();

    // Apply action filter for Vault upload
    await page.getByLabel('Filter by action').selectOption('VAULT_DOC_UPLOAD');
    await expect(page.locator('table').getByText('VAULT_DOC_UPLOAD').first()).toBeVisible();

    // Open audit event details modal
    await page
      .getByRole('button', { name: /Inspect audit /i })
      .first()
      .click();
    await expect(page.getByText('Redacted Metadata Payload')).toBeVisible();
    await page.keyboard.press('Escape');

    // Clear filter and export CSV
    await page.getByLabel('Filter by action').selectOption('');
    const csvDownloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Export CSV/i }).click();
    const csvDownload = await csvDownloadPromise;
    expect(csvDownload.suggestedFilename()).toMatch(/^autodesk-security-audit-.*\.csv$/);
    const csvPath = await csvDownload.path();
    expect(csvPath).toBeTruthy();
    if (csvPath) {
      const csvText = fs.readFileSync(csvPath, 'utf-8');
      expect(csvText).toContain('Audit ID');
      expect(csvText).toContain('Action');
    }

    // F4. Module 06D: Financial Audit Trail, Diff Inspector & CSV Export (ADMIN)
    await page
      .locator('aside')
      .getByRole('button', { name: /Financial Audit/i })
      .click();
    await expect(page.getByText('Financial Audit Trail')).toBeVisible();
    await expect(page.getByText('Total Audit Events')).toBeVisible();
    await expect(page.getByText('Payment Audit Events')).toBeVisible();

    // Filter real records from the Financing & EMI Payment earlier in this E2E run
    await page.getByLabel('Filter financial action').selectOption('PAYMENT_COLLECT');
    await expect(page.locator('table').getByText('PAYMENT_COLLECT').first()).toBeVisible();

    // Open Change History Inspector modal
    await page
      .getByRole('button', { name: /Inspect financial audit /i })
      .first()
      .click();
    await expect(page.getByText('Before & After Value Comparison')).toBeVisible();
    await page.keyboard.press('Escape');

    // Clear filter and export CSV
    await page.getByLabel('Filter financial action').selectOption('');
    const finCsvPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Export CSV/i }).click();
    const finCsvDownload = await finCsvPromise;
    expect(finCsvDownload.suggestedFilename()).toMatch(/^autodesk-financial-audit-.*\.csv$/);
    const finCsvPath = await finCsvDownload.path();
    expect(finCsvPath).toBeTruthy();
    if (finCsvPath) {
      const finCsvText = fs.readFileSync(finCsvPath, 'utf-8');
      expect(finCsvText).toContain('Relevant Amount (INR)');
    }

    // G. Create STAFF & MANAGER users, Logout, and verify RBAC restrictions
    await page.getByRole('button', { name: /User Management/i }).click();
    await page.getByRole('button', { name: /Add Staff Member/i }).click();
    await page.getByPlaceholder('e.g. Amit Sharma').fill('Amit Staff');
    await page
      .getByPlaceholder('amit.sharma@autodesk-sultanpur.in')
      .fill('staff@autodesk-sultanpur.in');
    await page.getByPlaceholder('9876543210').fill('9000011111');
    await page
      .getByPlaceholder('At least 8 chars with uppercase, lowercase, digit & symbol')
      .fill('StaffPass@2026!');
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Create Account/i })
      .click();
    await expect(page.getByText('Amit Staff', { exact: true })).toBeVisible();

    // Also create MANAGER user to verify MANAGER RBAC on Security Audit
    await page.getByRole('button', { name: /Add Staff Member/i }).click();
    const managerDialog = page.getByRole('dialog');
    await managerDialog.getByPlaceholder('e.g. Amit Sharma').fill('Priya Manager');
    await managerDialog
      .getByPlaceholder('amit.sharma@autodesk-sultanpur.in')
      .fill('manager@autodesk-sultanpur.in');
    await managerDialog.getByPlaceholder('9876543210').fill('9000022222');
    await managerDialog.locator('select').selectOption('MANAGER');
    await managerDialog
      .getByPlaceholder('At least 8 chars with uppercase, lowercase, digit & symbol')
      .fill('ManagerPass@2026!');
    await managerDialog.getByRole('button', { name: /Create Account/i }).click();
    await expect(page.getByText('Priya Manager', { exact: true })).toBeVisible();

    // Logout from protected route redirects immediately to Login page
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByText('Sign In to Your Account')).toBeVisible();

    // Sign in as MANAGER and verify no Security Audit access in UI or direct API
    await page
      .getByPlaceholder('e.g. staff@autodesk-sultanpur.in')
      .fill('manager@autodesk-sultanpur.in');
    await page.getByPlaceholder('••••••••••••').fill('ManagerPass@2026!');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(page.getByText('Priya Manager', { exact: true })).toBeVisible();
    await expect(
      page.locator('aside').getByRole('button', { name: /Security Audit/i }),
    ).toHaveCount(0);
    await expect(
      page.locator('aside').getByRole('button', { name: /Financial Audit/i }),
    ).toHaveCount(0);

    const isolatedApi = await playwrightRequest.newContext();
    try {
      const mgrLoginRes = await isolatedApi.post('http://localhost:5055/api/v1/auth/login', {
        data: { email: 'manager@autodesk-sultanpur.in', password: 'ManagerPass@2026!' },
      });
      const mgrToken = (await mgrLoginRes.json()).data.accessToken as string;
      const mgrAuditRes = await isolatedApi.get('http://localhost:5055/api/v1/audit/security', {
        headers: { Authorization: `Bearer ${mgrToken}` },
      });
      expect(mgrAuditRes.status()).toBe(403);
      const mgrFinAuditRes = await isolatedApi.get('http://localhost:5055/api/v1/audit/financial', {
        headers: { Authorization: `Bearer ${mgrToken}` },
      });
      expect(mgrFinAuditRes.status()).toBe(403);
    } finally {
      await isolatedApi.dispose();
    }

    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Staff Sign In' }).click();
    await expect(page.getByText('Sign In to Your Account')).toBeVisible();

    // Sign in as STAFF
    await page
      .getByPlaceholder('e.g. staff@autodesk-sultanpur.in')
      .fill('staff@autodesk-sultanpur.in');
    await page.getByPlaceholder('••••••••••••').fill('StaffPass@2026!');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(page.getByText('Amit Staff', { exact: true })).toBeVisible();

    // Verify STAFF RBAC sidebar visibility: no User Management and no Finance & EMI dashboard
    await expect(
      page.locator('aside').getByRole('button', { name: /User Management/i }),
    ).toHaveCount(0);
    await expect(page.locator('aside').getByRole('button', { name: /Finance & EMI/i })).toHaveCount(
      0,
    );
    await expect(
      page.locator('aside').getByRole('button', { name: /Financing Plans/i }),
    ).toBeVisible();

    // Verify STAFF RBAC inside Encrypted S3 Vault (can view/upload, cannot review/archive/delete)
    await page
      .locator('aside')
      .getByRole('button', { name: /Encrypted S3 Vault/i })
      .click();
    await expect(page.getByText('sultanpur-trade-license.pdf').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Upload Document/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Review DOC-/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Archive DOC-/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Delete DOC-/i })).toHaveCount(0);

    // Verify STAFF cannot see Security Audit link or call Security Audit API directly (403)
    await expect(
      page.locator('aside').getByRole('button', { name: /Security Audit/i }),
    ).toHaveCount(0);
    await expect(
      page.locator('aside').getByRole('button', { name: /Financial Audit/i }),
    ).toHaveCount(0);
    const staffApi = await playwrightRequest.newContext();
    try {
      const staffLoginRes = await staffApi.post('http://localhost:5055/api/v1/auth/login', {
        data: { email: 'staff@autodesk-sultanpur.in', password: 'StaffPass@2026!' },
      });
      const staffToken = (await staffLoginRes.json()).data.accessToken as string;
      const staffAuditRes = await staffApi.get('http://localhost:5055/api/v1/audit/security', {
        headers: { Authorization: `Bearer ${staffToken}` },
      });
      expect(staffAuditRes.status()).toBe(403);
      const staffFinAuditRes = await staffApi.get('http://localhost:5055/api/v1/audit/financial', {
        headers: { Authorization: `Bearer ${staffToken}` },
      });
      expect(staffFinAuditRes.status()).toBe(403);
    } finally {
      await staffApi.dispose();
    }
  });
});
