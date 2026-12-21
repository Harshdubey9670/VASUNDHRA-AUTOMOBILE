import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { User } from '../models/user.model.js';
import { Customer, type ICustomer } from '../models/customer.model.js';
import { CustomerDocument } from '../models/customerDocument.model.js';
import { VaultDocument } from '../models/vaultDocument.model.js';
import { VehicleDocument } from '../models/vehicleDocument.model.js';
import { VehicleModel, type IVehicleModel } from '../models/vehicleModel.model.js';
import { VehicleInventory, type IVehicleInventory } from '../models/vehicleInventory.model.js';
import { Sale, type ISale } from '../models/sale.model.js';
import { InstallmentPlan } from '../models/installmentPlan.model.js';
import { Installment } from '../models/installment.model.js';
import { Payment } from '../models/payment.model.js';
import { PaymentAllocation } from '../models/paymentAllocation.model.js';
import { AuditLog } from '../models/auditLog.model.js';
import { FinancialAudit } from '../models/financialAudit.model.js';
import { issueTestAccessToken } from './helpers/issueTestToken.js';
import { PasswordService } from '../services/password.service.js';
import { InstallmentService } from '../modules/finance/installment.service.js';

const app = createApp();

describe('Phase 10 Remediation: Financial Accounting, Buyer Profile, Reports & Security', () => {
  let adminToken: string;
  let managerToken: string;
  let staffToken: string;
  let adminId: string;

  let testCustomer: ICustomer;
  let testVehicleModel: IVehicleModel;
  let testVehicle: IVehicleInventory;
  let testSale: ISale;

  let cachedPasswordHash: string;

  beforeAll(async () => {
    cachedPasswordHash = await PasswordService.hashPassword('Pass@123456');
  });

  beforeEach(async () => {
    await Promise.all([
      FinancialAudit.deleteMany({}),
      AuditLog.deleteMany({}),
      PaymentAllocation.deleteMany({}),
      Payment.deleteMany({}),
      Installment.deleteMany({}),
      InstallmentPlan.deleteMany({}),
      Sale.deleteMany({}),
      VaultDocument.deleteMany({}),
      VehicleDocument.deleteMany({}),
      CustomerDocument.deleteMany({}),
      VehicleInventory.deleteMany({}),
      VehicleModel.deleteMany({}),
      Customer.deleteMany({}),
      User.deleteMany({}),
    ]);

    const adminUser = await User.create({
      name: 'Owner Admin',
      email: 'owner.phase10@autodesk-sultanpur.in',
      phone: '9876543210',
      passwordHash: cachedPasswordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
    });
    adminId = adminUser._id.toString();
    adminToken = await issueTestAccessToken({
      userId: adminId,
      role: 'ADMIN',
      tokenFamilyId: 'p10-admin',
      branch: 'Sultanpur Central',
    });

    const managerUser = await User.create({
      name: 'Branch Manager',
      email: 'manager.phase10@autodesk-sultanpur.in',
      phone: '9876543211',
      passwordHash: cachedPasswordHash,
      role: 'MANAGER',
      status: 'ACTIVE',
    });
    managerToken = await issueTestAccessToken({
      userId: managerUser._id.toString(),
      role: 'MANAGER',
      tokenFamilyId: 'p10-manager',
      branch: 'Sultanpur Central',
    });

    const staffUser = await User.create({
      name: 'Counter Staff',
      email: 'staff.phase10@autodesk-sultanpur.in',
      phone: '9876543212',
      passwordHash: cachedPasswordHash,
      role: 'STAFF',
      status: 'ACTIVE',
    });
    staffToken = await issueTestAccessToken({
      userId: staffUser._id.toString(),
      role: 'STAFF',
      tokenFamilyId: 'p10-staff',
      branch: 'Sultanpur Central',
    });

    testCustomer = await Customer.create({
      customerCode: 'CUST-20261201-0001',
      fullName: 'Synthetic Buyer Alpha',
      primaryPhone: '9876501111',
      alternatePhone: '9876502222',
      customerType: 'INDIVIDUAL',
      address: {
        houseOrVillage: 'Civil Lines',
        city: 'Sultanpur',
        district: 'Sultanpur',
        state: 'Uttar Pradesh',
        pincode: '228001',
      },
      notes: 'Synthetic test buyer note',
      kycStatus: 'VERIFIED',
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    testVehicleModel = await VehicleModel.create({
      modelCode: 'MOD-20261201-0001',
      brand: 'Piaggio',
      modelName: 'Ape E-City FX',
      variant: 'Lithium Swappable',
      vehicleType: 'E_RICKSHAW',
      fuelType: 'ELECTRIC',
      seatingCapacity: 'Driver + 3',
      status: 'ACTIVE',
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    testVehicle = await VehicleInventory.create({
      vehicleCode: 'VEH-20261201-0001',
      vehicleModelId: testVehicleModel._id,
      supplierId: adminUser._id,
      chassisNumber: 'MD2TESTPHASE10CH1',
      registrationNumber: 'UP44TEST01',
      motorNumber: 'MTR-EV-P10-001',
      batterySerialNumbers: ['BAT-P10-1'],
      colour: 'Royal Blue',
      purchaseDate: new Date(),
      purchasePrice: 170000,
      additionalCosts: 5000,
      landedCost: 175000,
      currentStatus: 'SOLD',
      receivedAt: new Date(),
      receivedBy: adminUser._id,
      stockLocation: 'Sultanpur Showroom',
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    // Confirmed installment sale: GrandTotal = 200,000; Down Payment paid at sale = 50,000
    testSale = await Sale.create({
      saleCode: 'SALE-20261201-0001',
      invoiceNumber: 'INV-20261201-0001',
      customerId: testCustomer._id,
      vehicleInventoryId: testVehicle._id,
      vehicleModelId: testVehicleModel._id,
      saleType: 'INSTALLMENT',
      saleStatus: 'CONFIRMED',
      invoiceDate: new Date(),
      vehiclePrice: 190476.19,
      discountAmount: 0,
      taxableAmount: 190476.19,
      cgstRate: 2.5,
      cgstAmount: 4761.9,
      sgstRate: 2.5,
      sgstAmount: 4761.91,
      igstRate: 0,
      igstAmount: 0,
      additionalCharges: 0,
      roundOff: 0,
      grandTotal: 200000,
      paymentPlan: 'DOWN_PAYMENT_INSTALLMENT',
      downPaymentAmount: 50000,
      amountPaidAtSale: 50000,
      balanceAmount: 150000,
      financedInterestAmount: 0,
      waivedAmount: 0,
      paymentStatus: 'PARTIALLY_PAID',
      paymentMode: 'CASH',
      customerSnapshot: {
        customerId: testCustomer._id.toString(),
        customerCode: testCustomer.customerCode,
        fullName: testCustomer.fullName,
        customerType: 'INDIVIDUAL',
        phone: testCustomer.primaryPhone,
        addressLine: 'Civil Lines',
        city: 'Sultanpur',
        state: 'Uttar Pradesh',
        stateCode: '09',
        pincode: '228001',
      },
      vehicleSnapshot: {
        vehicleInventoryId: testVehicle._id.toString(),
        stockCode: testVehicle.vehicleCode,
        vehicleModelId: testVehicleModel._id.toString(),
        brand: testVehicleModel.brand,
        modelName: testVehicleModel.modelName,
        variant: testVehicleModel.variant,
        vehicleType: testVehicleModel.vehicleType,
        fuelType: testVehicleModel.fuelType,
        colour: testVehicle.colour,
        chassisNumber: testVehicle.chassisNumber,
        registrationNumber: testVehicle.registrationNumber,
        motorNumber: testVehicle.motorNumber,
        manufacturingYear: 2026,
      },
      dealershipSnapshot: {
        legalName: 'AutoDesk DMS Sultanpur',
        tradeName: 'AutoDesk Sultanpur Dealership',
        address: 'Civil Lines, Sultanpur, UP',
        city: 'Sultanpur',
        state: 'Uttar Pradesh',
        stateCode: '09',
        pincode: '228001',
        phone: '9876543210',
        email: 'info@autodesk-sultanpur.in',
        gstin: '09AAACA1234A1Z5',
      },
      taxRuleSnapshot: {
        ruleName: 'E-Rickshaw 5% GST',
        hsnCode: '8703',
        taxRate: 5,
        cgstRate: 2.5,
        sgstRate: 2.5,
        igstRate: 0,
        isInterState: false,
        pricingMode: 'TAX_EXCLUSIVE',
      },
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });
  });

  it('computes declining REDUCING_BALANCE amortization with exact principal and total reconciliation', () => {
    const result = InstallmentService.calculateFinancingTerms(
      120000,
      12,
      'REDUCING_BALANCE',
      12,
      'MONTHLY',
    );

    expect(result.installmentAmounts).toHaveLength(12);
    // Declining interest per installment
    expect(result.installmentAmounts[0].interest).toBeGreaterThan(
      result.installmentAmounts[1].interest,
    );
    expect(result.installmentAmounts[1].interest).toBeGreaterThan(
      result.installmentAmounts[10].interest,
    );

    const sumPrincipal = Number(
      result.installmentAmounts.reduce((acc, i) => acc + i.principal, 0).toFixed(2),
    );
    const sumInterest = Number(
      result.installmentAmounts.reduce((acc, i) => acc + i.interest, 0).toFixed(2),
    );
    const sumTotal = Number(
      result.installmentAmounts.reduce((acc, i) => acc + i.total, 0).toFixed(2),
    );

    expect(sumPrincipal).toBe(120000);
    expect(sumInterest).toBe(result.totalInterest);
    expect(sumTotal).toBe(result.totalPayable);
    expect(Number((sumPrincipal + sumInterest).toFixed(2))).toBe(result.totalPayable);
  });

  it('enforces DRAFT exclusion, DRAFT payment guards, dashboard non-double-counting, reversal, waiver & restructure invariants', async () => {
    // 1. Attempt invalid plan with downPayment < already paid at sale (50000) -> 400
    const badPlanRes = await request(app)
      .post('/api/v1/financing')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        saleId: testSale._id.toString(),
        downPaymentAmount: 20000,
        interestMethod: 'FLAT_RATE',
        interestRateAnnualPercent: 12,
        installmentCount: 12,
        installmentFrequency: 'MONTHLY',
        firstDueDate: '2026-01-15',
      });
    expect(badPlanRes.status).toBe(400);

    // 2. Create valid DRAFT plan: 150,000 principal, 12% flat over 12 months => interest 18,000, total 168,000 (14,000/EMI)
    const createPlanRes = await request(app)
      .post('/api/v1/financing')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        saleId: testSale._id.toString(),
        downPaymentAmount: 50000,
        interestMethod: 'FLAT_RATE',
        interestRateAnnualPercent: 12,
        installmentCount: 12,
        installmentFrequency: 'MONTHLY',
        firstDueDate: '2027-02-01',
      });
    expect(createPlanRes.status).toBe(201);
    const planId = createPlanRes.body.data.id as string;
    expect(createPlanRes.body.data.planStatus).toBe('DRAFT');
    expect(createPlanRes.body.data.totalInterestAmount).toBe(18000);
    expect(createPlanRes.body.data.totalPayableAmount).toBe(168000);

    // Dashboard MUST exclude DRAFT plan from active portfolio, principal, interest & overdue totals
    const dashWhileDraft = await request(app)
      .get('/api/v1/finance/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dashWhileDraft.status).toBe(200);
    expect(dashWhileDraft.body.data.draftFinancingPlansCount).toBe(1);
    expect(dashWhileDraft.body.data.totalFinancedAmount).toBe(0);
    expect(dashWhileDraft.body.data.totalEmiPayableOutstanding).toBe(0);
    expect(dashWhileDraft.body.data.totalOutstandingPrincipal).toBe(0);
    expect(dashWhileDraft.body.data.totalOutstandingInterest).toBe(0);
    expect(dashWhileDraft.body.data.overdueInstallmentAmount).toBe(0);

    // Collecting INSTALLMENT against DRAFT plan MUST fail with 400
    const draftPayRes = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        saleId: testSale._id.toString(),
        installmentPlanId: planId,
        paymentAmount: 14000,
        paymentMethod: 'CASH',
        paymentPurpose: 'INSTALLMENT',
      });
    expect(draftPayRes.status).toBe(400);

    // 3. Activate plan -> syncs Sale.financedInterestAmount (18000) & Sale.balanceAmount (168000)
    const activateRes = await request(app)
      .patch(`/api/v1/financing/${planId}/activate`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({});
    expect(activateRes.status).toBe(200);
    expect(activateRes.body.data.planStatus).toBe('ACTIVE');

    const saleAfterActivate = await Sale.findById(testSale._id);
    expect(saleAfterActivate?.financedInterestAmount).toBe(18000);
    expect(saleAfterActivate?.balanceAmount).toBe(168000);

    // Dashboard now reflects exact 150,000 principal + 18,000 interest = 168,000 outstanding (no double-counting!)
    const dashActive = await request(app)
      .get('/api/v1/finance/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dashActive.body.data.activeFinancingPlansCount).toBe(1);
    expect(dashActive.body.data.totalFinancedAmount).toBe(150000);
    expect(dashActive.body.data.totalOutstandingPrincipal).toBe(150000);
    expect(dashActive.body.data.totalOutstandingInterest).toBe(18000);
    expect(dashActive.body.data.totalEmiPayableOutstanding).toBe(168000);

    // 4. Full EMI #1 (14,000) + Partial EMI #2 (5,000) + Multi-installment payment (15,000 = 9,000 on EMI #2 + 6,000 on EMI #3)
    const pay1Res = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        saleId: testSale._id.toString(),
        installmentPlanId: planId,
        paymentAmount: 14000,
        paymentMethod: 'CASH',
        paymentPurpose: 'INSTALLMENT',
      });
    expect(pay1Res.status).toBe(201);

    const pay2Res = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        saleId: testSale._id.toString(),
        installmentPlanId: planId,
        paymentAmount: 5000,
        paymentMethod: 'UPI',
        transactionReference: 'UPI-P10-PARTIAL',
        paymentPurpose: 'PARTIAL_PAYMENT',
      });
    expect(pay2Res.status).toBe(201);

    const pay3Res = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        saleId: testSale._id.toString(),
        installmentPlanId: planId,
        paymentAmount: 15000,
        paymentMethod: 'BANK_TRANSFER',
        transactionReference: 'NEFT-P10-MULTI',
        paymentPurpose: 'INSTALLMENT',
      });
    expect(pay3Res.status).toBe(201);
    expect(pay3Res.body.data.allocations).toHaveLength(2);

    // Total collected = 50,000 (initial down payment field, not Payment doc) + 34,000 via payments
    // Remaining = 168,000 - 34,000 = 134,000
    const saleMid = await Sale.findById(testSale._id);
    const planMid = await InstallmentPlan.findById(planId);
    expect(saleMid?.amountPaidAtSale).toBe(84000);
    expect(saleMid?.balanceAmount).toBe(134000);
    expect(planMid?.outstandingAmount).toBe(134000);

    // 5. Reverse Pay #3 (15,000) -> restores exact 149,000 balance across Sale & Plan!
    const pay3Id = pay3Res.body.data.id as string;
    const revRes = await request(app)
      .post(`/api/v1/payments/${pay3Id}/reverse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reversalReason: 'Cheque bounced / bank reversal verification' });
    expect(revRes.status).toBe(200);
    expect(revRes.body.data.paymentStatus).toBe('REVERSED');

    const saleAfterRev = await Sale.findById(testSale._id);
    const planAfterRev = await InstallmentPlan.findById(planId);
    expect(saleAfterRev?.amountPaidAtSale).toBe(69000);
    expect(saleAfterRev?.balanceAmount).toBe(149000);
    expect(planAfterRev?.outstandingAmount).toBe(149000);

    // 6. Waive remainder of EMI #2 (9,000): waivedAmount becomes 9,000; cash paid stays 69,000!
    const insList = await Installment.find({ installmentPlanId: planId }).sort({
      installmentNumber: 1,
    });
    const emi2 = insList[1];
    expect(emi2.remainingAmount).toBe(9000);

    const waiveRes = await request(app)
      .patch(`/api/v1/installments/${emi2._id.toString()}/waive`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ waiverReason: 'Owner goodwill waiver on second EMI' });
    expect(waiveRes.status).toBe(200);

    const saleAfterWaive = await Sale.findById(testSale._id);
    const planAfterWaive = await InstallmentPlan.findById(planId);
    expect(saleAfterWaive?.amountPaidAtSale).toBe(69000);
    expect(saleAfterWaive?.waivedAmount).toBe(9000);
    expect(saleAfterWaive?.balanceAmount).toBe(140000);
    expect(planAfterWaive?.outstandingAmount).toBe(140000);

    // Dashboard checks totalCashCollected (19,000 via Payment table), waived (9,000), reversed (15,000)
    const dashAfterWaive = await request(app)
      .get('/api/v1/finance/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dashAfterWaive.body.data.totalCashCollected).toBe(19000);
    expect(dashAfterWaive.body.data.totalWaivedAmount).toBe(9000);
    expect(dashAfterWaive.body.data.totalReversedAmount).toBe(15000);
    expect(dashAfterWaive.body.data.totalReversedPaymentsCount).toBe(1);
    expect(dashAfterWaive.body.data.totalEmiPayableOutstanding).toBe(140000);
    expect(dashAfterWaive.body.data.totalSalesOutstanding).toBe(140000);
    expect(
      Number(
        (
          dashAfterWaive.body.data.totalOutstandingPrincipal +
          dashAfterWaive.body.data.totalOutstandingInterest
        ).toFixed(2),
      ),
    ).toBe(140000);

    // 7. Restructure remaining balance into 5 ZERO_INTEREST installments
    const restRes = await request(app)
      .post(`/api/v1/financing/${planId}/restructure`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        newInstallmentCount: 5,
        newInterestMethod: 'ZERO_INTEREST',
        newInterestRateAnnualPercent: 0,
        newFrequency: 'MONTHLY',
        restructureReason: 'Rescheduling customer into 5 zero-interest EMIs',
      });
    expect(restRes.status).toBe(200);
    const activeNewInstallments = await Installment.find({
      installmentPlanId: planId,
      installmentStatus: { $nin: ['PAID', 'WAIVED'] },
    });
    expect(activeNewInstallments).toHaveLength(5);
    const allInstallmentsAfterRestructure = await Installment.find({ installmentPlanId: planId });
    expect(allInstallmentsAfterRestructure).toHaveLength(7);
    const saleAfterRestructure = await Sale.findById(testSale._id);
    expect(saleAfterRestructure?.balanceAmount).toBe(restRes.body.data.outstandingAmount);
  });

  it('strips storageKey, enforces Vault VEHICLE_RECORD RBAC, searches alternatePhone/chassis/reg, and unifies buyer profile', async () => {
    // STAFF uploads customer Aadhaar doc -> succeeds & omits storageKey
    const custDocUpload = await request(app)
      .post(`/api/v1/customers/${testCustomer._id.toString()}/documents`)
      .set('Authorization', `Bearer ${staffToken}`)
      .field('documentType', 'AADHAAR')
      .attach('file', Buffer.from('%PDF-1.4\nSynthetic Aadhaar PDF'), {
        filename: 'aadhaar-front.pdf',
        contentType: 'application/pdf',
      });
    expect(custDocUpload.status).toBe(201);
    expect(custDocUpload.body.data.storageKey).toBeUndefined();

    // STAFF attempting to upload VEHICLE_RECORD via Vault -> 403 Forbidden
    const staffVaultVeh = await request(app)
      .post('/api/v1/vault/documents')
      .set('Authorization', `Bearer ${staffToken}`)
      .field('category', 'VEHICLE_RECORD')
      .field('vehicleInventoryId', testVehicle._id.toString())
      .attach('file', Buffer.from('%PDF-1.4\nRC'), {
        filename: 'rc-book.pdf',
        contentType: 'application/pdf',
      });
    expect(staffVaultVeh.status).toBe(403);

    // MANAGER uploads vehicle invoice document via Vehicle endpoint -> succeeds & omits storageKey
    const mgrVehUpload = await request(app)
      .post(`/api/v1/inventory/vehicles/${testVehicle._id.toString()}/documents`)
      .set('Authorization', `Bearer ${managerToken}`)
      .field('documentType', 'VEHICLE_INVOICE')
      .attach('file', Buffer.from('%PDF-1.4\nVehicle Invoice'), {
        filename: 'vehicle-invoice.pdf',
        contentType: 'application/pdf',
      });
    expect(mgrVehUpload.status).toBe(201);
    expect(mgrVehUpload.body.data.storageKey).toBeUndefined();

    // STAFF uploads linked customer-sale doc in Vault
    const staffVaultCust = await request(app)
      .post('/api/v1/vault/documents')
      .set('Authorization', `Bearer ${staffToken}`)
      .field('category', 'INSURANCE_POLICY')
      .field('customerId', testCustomer._id.toString())
      .field('saleId', testSale._id.toString())
      .attach('file', Buffer.from('%PDF-1.4\nInsurance Policy'), {
        filename: 'insurance-policy.pdf',
        contentType: 'application/pdf',
      });
    expect(staffVaultCust.status).toBe(201);

    // Customer search by alternatePhone, chassisNumber, and registrationNumber
    for (const term of ['9876502222', 'MD2TESTPHASE10CH1', 'UP44TEST01']) {
      const searchRes = await request(app)
        .get(`/api/v1/customers?search=${encodeURIComponent(term)}`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(searchRes.status).toBe(200);
      expect(searchRes.body.data).toHaveLength(1);
      expect(searchRes.body.data[0].id).toBe(testCustomer._id.toString());
    }

    // Unified Buyer Profile returns notes, vaultDocuments, vehicleDocuments, and live financialSummary (zero raw storageKey)
    const detailRes = await request(app)
      .get(`/api/v1/customers/${testCustomer._id.toString()}`)
      .set('Authorization', `Bearer ${staffToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.notes).toBe('Synthetic test buyer note');
    expect(detailRes.body.data.documents).toHaveLength(1);
    expect(detailRes.body.data.documents[0].storageKey).toBeUndefined();
    expect(detailRes.body.data.vaultDocuments.length).toBeGreaterThanOrEqual(1);
    expect(detailRes.body.data.vehicleDocuments).toHaveLength(1);
    expect(detailRes.body.data.vehicleDocuments[0].storageKey).toBeUndefined();
    expect(detailRes.body.data.vehicleDocuments[0].registrationNumber).toBe('UP44TEST01');
    expect(detailRes.body.data.financialSummary.totalSaleAmount).toBe(200000);
    expect(detailRes.body.data.financialSummary.totalCashPaid).toBe(50000);
    expect(detailRes.body.data.financialSummary.totalOutstandingBalance).toBe(150000);
  });

  it('serves accurate Customer List, Sales Register, Payment Register, Outstanding Reports & audited CSV exports with RBAC', async () => {
    const planRes = await request(app)
      .post('/api/v1/financing')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        saleId: testSale._id.toString(),
        downPaymentAmount: 50000,
        interestMethod: 'ZERO_INTEREST',
        interestRateAnnualPercent: 0,
        installmentCount: 3,
        installmentFrequency: 'MONTHLY',
        firstDueDate: '2027-03-01',
      });
    const planId = planRes.body.data.id as string;
    await request(app)
      .patch(`/api/v1/financing/${planId}/activate`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({});

    await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        saleId: testSale._id.toString(),
        installmentPlanId: planId,
        paymentAmount: 25000,
        paymentDate: new Date().toISOString().slice(0, 10),
        paymentMethod: 'UPI',
        transactionReference: 'UPI-RPT-100',
        paymentPurpose: 'INSTALLMENT',
      });

    // STAFF must get 403 on all financial report endpoints
    const staffCustReport = await request(app)
      .get('/api/v1/finance/reports/customers')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staffCustReport.status).toBe(403);

    // MANAGER/ADMIN receive accurate aggregated JSON reports
    const todayStr = new Date().toISOString().slice(0, 10);

    const custRpt = await request(app)
      .get('/api/v1/finance/reports/customers')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(custRpt.status).toBe(200);
    expect(custRpt.body.data).toHaveLength(1);
    expect(custRpt.body.data[0].totalOutstanding).toBe(125000);
    expect(custRpt.body.data[0].aadhaarLastFour).toBeUndefined();

    const salesRpt = await request(app)
      .get(
        `/api/v1/finance/reports/sales-register?vehicleType=E_RICKSHAW&fromDate=${todayStr}&toDate=${todayStr}`,
      )
      .set('Authorization', `Bearer ${managerToken}`);
    expect(salesRpt.status).toBe(200);
    expect(salesRpt.body.data).toHaveLength(1);
    expect(salesRpt.body.data[0].registrationNumber).toBe('UP44TEST01');
    expect(salesRpt.body.data[0].balanceAmount).toBe(125000);

    const payRpt = await request(app)
      .get(
        `/api/v1/finance/reports/payment-register?paymentMethod=UPI&fromDate=${todayStr}&toDate=${todayStr}`,
      )
      .set('Authorization', `Bearer ${managerToken}`);
    expect(payRpt.status).toBe(200);
    expect(payRpt.body.data).toHaveLength(1);
    expect(payRpt.body.data[0].paymentAmount).toBe(25000);

    const outRpt = await request(app)
      .get('/api/v1/finance/reports/customer-outstanding?accountStatus=ACTIVE_EMI')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(outRpt.status).toBe(200);
    expect(outRpt.body.data).toHaveLength(1);
    expect(outRpt.body.data[0].totalOutstandingBalance).toBe(125000);
    expect(outRpt.body.data[0].nextEmiAmount).toBe(25000);

    // CSV export succeeds & emits REPORT_EXPORT audit log
    const csvRes = await request(app)
      .get('/api/v1/finance/reports/customer-outstanding/export')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('Synthetic Buyer Alpha');

    const auditCount = await AuditLog.countDocuments({ action: 'REPORT_EXPORT' });
    expect(auditCount).toBe(1);
  });
});
