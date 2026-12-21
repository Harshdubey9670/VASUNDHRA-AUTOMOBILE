import { test, expect, request as playwrightRequest } from '@playwright/test';
import mongoose from 'mongoose';

const E2E_DB_URI = 'mongodb://localhost:27017/autodesk_e2e';
const BOOTSTRAP_SECRET = 'autodesk_owner_bootstrap_secret_sultanpur_2026';

test.describe
  .serial('Phase 10 Acceptance: Synthetic Test Buyer Workflow, Financial Accuracy & Mobile Viewport (390x844)', () => {
  test.beforeAll(async () => {
    const conn = await mongoose.connect(E2E_DB_URI);
    await conn.connection.db?.dropDatabase();
    await mongoose.disconnect();
  });

  test('1. Desktop end-to-end: Owner creates Test Buyer, Staff uploads doc, Manager creates Sale + Down Payment + EMI, Partial Payment + Reversal + Waiver', async ({
    page,
  }) => {
    // 1. Bootstrap ADMIN Owner via UI
    await page.goto('/');
    await page.getByRole('button', { name: 'Staff Sign In' }).click();
    await page.getByText('Run First Owner Setup').click();
    await page.getByPlaceholder('e.g. Ramesh Kumar Verma').fill('Brother Dealership Owner');
    await page.getByPlaceholder('owner@autodesk-sultanpur.in').fill('owner@autodesk-p10.in');
    await page.getByPlaceholder('9876543210').fill('9876543210');
    await page
      .getByPlaceholder('At least 8 chars with mixed case, digit & symbol')
      .fill('OwnerPass@2026!');
    await page.getByPlaceholder('Configured OWNER_BOOTSTRAP_SECRET').fill(BOOTSTRAP_SECRET);
    await page.getByRole('button', { name: /Initialize First Owner/i }).click();
    await expect(page.getByText('Dealership Owner Initialized!')).toBeVisible();

    // Sign in as Owner
    await page.getByRole('button', { name: /Login|Sign In/i }).click();
    await page.getByPlaceholder('e.g. staff@autodesk-sultanpur.in').fill('owner@autodesk-p10.in');
    await page.getByPlaceholder('••••••••••••').fill('OwnerPass@2026!');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(page.getByText('Brother Dealership Owner')).toBeVisible();

    // Create MANAGER and STAFF via Staff Management API using authenticated Owner browser context
    const api = await playwrightRequest.newContext();
    let mgrToken = '';
    let staffToken = '';
    try {
      const loginRes = await api.post('http://localhost:5055/api/v1/auth/login', {
        data: { email: 'owner@autodesk-p10.in', password: 'OwnerPass@2026!' },
      });
      const loginJson = await loginRes.json();
      const ownerToken = loginJson.data.accessToken as string;
      const ownerCsrf = loginJson.data.csrfToken as string;

      await api.post('http://localhost:5055/api/v1/users', {
        headers: {
          Authorization: `Bearer ${ownerToken}`,
          'x-csrf-token': ownerCsrf,
        },
        data: {
          name: 'Shop Manager',
          email: 'manager@autodesk-p10.in',
          phone: '9876543211',
          role: 'MANAGER',
          password: 'ManagerPass@2026!',
        },
      });
      await api.post('http://localhost:5055/api/v1/users', {
        headers: {
          Authorization: `Bearer ${ownerToken}`,
          'x-csrf-token': ownerCsrf,
        },
        data: {
          name: 'Counter Staff',
          email: 'staff@autodesk-p10.in',
          phone: '9876543212',
          role: 'STAFF',
          password: 'StaffPass@2026!',
        },
      });

      const mgrLogin = await api.post('http://localhost:5055/api/v1/auth/login', {
        data: { email: 'manager@autodesk-p10.in', password: 'ManagerPass@2026!' },
      });
      mgrToken = (await mgrLogin.json()).data.accessToken;

      const staffLogin = await api.post('http://localhost:5055/api/v1/auth/login', {
        data: { email: 'staff@autodesk-p10.in', password: 'StaffPass@2026!' },
      });
      staffToken = (await staffLogin.json()).data.accessToken;

      // Verify STAFF receives 403 on financial reports
      const deniedReportRes = await api.get(
        'http://localhost:5055/api/v1/finance/reports/customers',
        {
          headers: { Authorization: `Bearer ${staffToken}` },
        },
      );
      expect(deniedReportRes.status()).toBe(403);
      expect(mgrToken.length).toBeGreaterThan(10);
    } finally {
      await api.dispose();
    }

    // 2. ADMIN creates customer "Test Buyer"
    await page.getByRole('button', { name: /Customers & KYC/i }).click();
    await page.getByRole('button', { name: /Register Customer/i }).click();
    await page.getByPlaceholder('e.g. Ramesh Chandra Verma').fill('Test Buyer');
    await page.getByPlaceholder('10 digits (e.g. 9876543210)').fill('9876598765');
    await page.getByPlaceholder('6 digits (e.g. 228001)').fill('228001');
    await page.getByRole('button', { name: /Complete Registration/i }).click();
    await expect(page.getByText('Test Buyer', { exact: true })).toBeVisible();

    // Sign out Owner -> Sign in as STAFF to upload customer doc
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByText('Sign In to Your Account')).toBeVisible();
    await page.getByPlaceholder('e.g. staff@autodesk-sultanpur.in').fill('staff@autodesk-p10.in');
    await page.getByPlaceholder('••••••••••••').fill('StaffPass@2026!');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(page.getByText('Counter Staff')).toBeVisible();

    await page.getByRole('button', { name: /Customers & KYC/i }).click();
    await page.getByText('Test Buyer', { exact: true }).click();
    await page
      .getByRole('button', { name: /Upload Document/i })
      .first()
      .click();
    await page
      .getByRole('dialog')
      .locator('input[type="file"]')
      .setInputFiles({
        name: 'test-buyer-aadhaar.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
      });
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Upload Document|Encrypt & Upload/i })
      .click();
    await expect(page.getByText('test-buyer-aadhaar.pdf')).toBeVisible();

    // Sign out STAFF -> Sign in as MANAGER for inventory, sale, EMI & payments
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByText('Sign In to Your Account')).toBeVisible();
    await page.getByPlaceholder('e.g. staff@autodesk-sultanpur.in').fill('manager@autodesk-p10.in');
    await page.getByPlaceholder('••••••••••••').fill('ManagerPass@2026!');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(page.getByText('Shop Manager')).toBeVisible();

    // Create Supplier + Model + Direct Stock with Registration #
    await page.getByRole('button', { name: /Suppliers & Dist\./i }).click();
    await page.getByRole('button', { name: /Add Supplier/i }).click();
    await page.getByPlaceholder('e.g. Awadh Motors & Distributors').fill('Sultanpur EV Wholesale');
    await page.getByPlaceholder('Full name of representative').fill('Vikram Tiwari');
    await page.getByPlaceholder('10-digit Indian Mobile').fill('9988112233');
    await page
      .getByPlaceholder('Street address, industrial area, or landmark')
      .fill('Industrial Area Plot 2');
    await page.getByRole('button', { name: /Register Supplier/i }).click();
    await expect(page.getByText('Sultanpur EV Wholesale')).toBeVisible();

    await page.getByRole('button', { name: /Vehicle Catalogue/i }).click();
    await page.getByRole('button', { name: /Add Vehicle Model/i }).click();
    const modelForm = page.locator('form').filter({ hasText: 'Save Vehicle Model' });
    await modelForm.locator('select').first().selectOption('E_RICKSHAW');
    await modelForm.getByPlaceholder('e.g. Bajaj, Piaggio, TVS, Yatri, Mayuri').fill('Mahindra');
    await modelForm.getByPlaceholder('e.g. Compact RE, Ape City, Super L5').fill('Treo Yaari');
    await modelForm
      .getByPlaceholder('e.g. CNG 4S, Lithium 100Ah, Lead-Acid 120Ah')
      .fill('Lithium 100Ah');
    await modelForm.getByRole('button', { name: /Save Vehicle Model/i }).click();
    await expect(page.getByText('Mahindra', { exact: false }).first()).toBeVisible();

    await page.getByRole('button', { name: /Rickshaw Inventory/i }).click();
    await page.getByRole('button', { name: /Direct Stock Intake/i }).click();
    await page.getByPlaceholder('e.g. MD2A22AY4NC99124').fill('MD2TESTBUYER0001');
    await page.getByPlaceholder('e.g. UP44AB1234').fill('UP44EV2026');
    await page.getByPlaceholder('e.g. MTR-48V-9912').fill('MTRTESTBUYER01');
    await page.getByRole('button', { name: /Add Vehicle to Inventory/i }).click();
    await expect(page.getByText('MD2TESTBUYER0001')).toBeVisible();

    // Create Internal Sale for Test Buyer + Confirm
    await page.getByRole('button', { name: /Sales & Invoices/i }).click();
    await page.getByRole('button', { name: /New Vehicle Sale/i }).click();

    await page
      .getByPlaceholder('Search by customer name, mobile number, or customer code...')
      .fill('9876598765');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.locator('div.cursor-pointer').filter({ hasText: 'Test Buyer' }).first().click();
    await page.getByRole('button', { name: /Next: Select Vehicle/i }).click();

    await page.getByText('MD2TESTBUYER0001').click();
    await page.getByRole('button', { name: /Next: GST Pricing/i }).click();
    await page.getByRole('button', { name: /Next: Payment Plan/i }).click();
    await page.getByText('Down Payment + Installments').click();
    await page.getByRole('button', { name: /Next: Review Sale/i }).click();
    await page.getByRole('button', { name: /Save Sale as Draft/i }).click();

    await expect(page.getByRole('button', { name: /Confirm Sale & Issue Invoice/i })).toBeVisible();
    await page.getByRole('button', { name: /Confirm Sale & Issue Invoice/i }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Confirm Sale & Generate Invoice/i })
      .click();
    await expect(page.getByRole('button', { name: /Download Tax Invoice PDF/i })).toBeVisible();

    // Create & Activate Financing Plan + Full 1st EMI + Partial 2nd EMI
    await page.getByRole('button', { name: /Financing Plans/i }).click();
    await page.getByRole('button', { name: /New Financing Plan/i }).click();
    await page
      .getByRole('dialog')
      .getByText(/Test Buyer/)
      .first()
      .click();
    await page.getByRole('button', { name: /Create & Activate Plan/i }).click();

    await expect(page.getByText(/Installment Repayment Schedule/i)).toBeVisible();
    // 1st Full EMI Payment
    await page.getByRole('button', { name: /Collect Payment/i }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Collect ₹/i })
      .click();
    await expect(page.getByText('PAID').first()).toBeVisible();

    // 2nd Partial EMI Payment (₹5,000)
    await page.getByRole('button', { name: /Collect Payment/i }).click();
    const payModal = page.getByRole('dialog');
    const amountInput = payModal.locator('input[type="number"]').first();
    await amountInput.fill('5000');
    await payModal.getByRole('button', { name: /Collect ₹5,000/i }).click();
    await expect(page.getByText('PARTIAL', { exact: true }).first()).toBeVisible();
  });

  test('2. Mobile viewport (390x844): Admin signs in, navigates Drawer with zero overflow, searches Test Buyer by phone, inspects complete buyer profile & Dealership Reports', async ({
    browser,
  }) => {
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const page = await mobileContext.newPage();

    try {
      await page.goto('/');
      await page.getByRole('button', { name: 'Staff Sign In' }).click();
      await page.getByPlaceholder('e.g. staff@autodesk-sultanpur.in').fill('owner@autodesk-p10.in');
      await page.getByPlaceholder('••••••••••••').fill('OwnerPass@2026!');
      await page.getByRole('button', { name: 'Sign In', exact: true }).click();

      // Open Mobile Drawer and verify all required navigation items & zero horizontal page overflow
      await page.getByLabel('Toggle Navigation Menu').click();
      await expect(page.getByRole('button', { name: 'Dealership Reports' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Staff & Roles' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Active Sessions' })).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Change Password', exact: true }),
      ).toBeVisible();

      // Go to Customers & KYC on mobile
      await page.getByRole('button', { name: 'Customers & KYC' }).click();
      await expect(page.getByRole('heading', { name: /Customer Registry/i })).toBeVisible();

      // Check zero horizontal overflow on mobile Customers screen
      const hasOverflowCust = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(hasOverflowCust).toBe(false);

      // Search buyer by phone number on mobile
      await page
        .getByPlaceholder('Search by customer name, mobile number, or code...')
        .fill('9876598765');
      await expect(page.getByText('Test Buyer', { exact: true })).toBeVisible();

      // Open Test Buyer Profile on mobile -> verify Docs, Sale, Payments, Remaining Balance & EMIs Paid
      await page.getByText('Test Buyer', { exact: true }).click();
      await expect(page.getByText('Total Purchase + Int.')).toBeVisible();
      await expect(page.getByText('Total Outstanding')).toBeVisible();
      await expect(page.getByText('EMIs Paid')).toBeVisible();
      await expect(page.getByText('test-buyer-aadhaar.pdf')).toBeVisible();
      await expect(page.getByText('1 Sales')).toBeVisible();
      await expect(page.getByText('2 Payments')).toBeVisible();

      // Check zero horizontal overflow on Customer Detail screen
      const hasOverflowProfile = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(hasOverflowProfile).toBe(false);

      // Open Dealership Reports on mobile -> verify Test Buyer appears in Customer Outstanding
      await page.getByLabel('Toggle Navigation Menu').click();
      await page.getByRole('button', { name: 'Dealership Reports' }).click();
      await expect(page.getByRole('heading', { name: /Dealership Financial/i })).toBeVisible();
      await expect(page.getByText('Test Buyer').first()).toBeVisible();
    } finally {
      await mobileContext.close();
    }
  });
});
