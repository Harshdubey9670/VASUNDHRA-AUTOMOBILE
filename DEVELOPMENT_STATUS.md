# AutoDesk Dealership Management System — Development Status

## Project Metadata

- **Branch**: Sultanpur, Uttar Pradesh, India
- **Dealership Profile**: Auto-Rickshaw & E-Rickshaw Dealership
- **Authorized Users**: 2–3 Staff (Owner/Admin, Manager, Staff)
- **Current Phase**: Phase 10 Business Remediation & Phase 11A Pre-Staging Hardening Complete Locally (`247/247` Vitest + `2/2` Mobile E2E + 19-Collection Restore Drill Pass Locally); Live Cloud Provisioning Blocked — **Staging Status: `NO-GO` (`CONDITIONAL GO` Awaiting Owner Approvals & Cloud Provisioning)** / **Production Status: `NO-GO`**

---

## Completed Modules

### Phase 0: Foundation & Architecture Audit (Completed & Verified)

- Clean npm workspaces monorepo structure (`apps/web`, `services/api`, `packages/shared-types`, `packages/validation`).
- Resilient Mongoose connection manager with roundtrip latency telemetry and auto-reconnection.
- Sensitive data masking logger redacting passwords, tokens, 12-digit Indian Aadhaar, and 10-character PAN cards.
- S3-compatible private document storage abstraction with AES-256 server-side encryption and presigned URLs.
- Reusable UI component library (Button, Input, Card, Badge, Modal, Table, Alert, LoadingSpinner) with Light/Dark theme.

### Module 01: Complete Authentication & Role-Based Access Control (Completed & Verified)

- **Database Models**:
  - `User`: normalized email, phone, Argon2id `passwordHash` (select: false), role (`ADMIN`, `MANAGER`, `STAFF`), status (`ACTIVE`, `INACTIVE`, `LOCKED`), `failedLoginAttempts`, `lockUntil`, `passwordChangedAt`, `lastLoginAt`, timestamps.
  - `Session`: user ref, `tokenFamilyId`, `refreshTokenHash` (SHA-256), `userAgent`, `ipAddress`, `expiresAt`, `revokedAt`, TTL index.
  - `PasswordResetToken`: user ref, `tokenHash` (SHA-256), `expiresAt`, `usedAt`, single-use enforcement.
  - `AuditLog`: `action`, `performedByUserId`, `targetEntity`, `targetEntityId`, `ipAddress`, `userAgent`, `metadata`, `timestamp`.
- **First Owner Initialization**:
  - One-time bootstrap process via CLI (`npm run bootstrap:owner`) or protected endpoint (`POST /api/v1/auth/setup/first-owner`).
  - Protected by `OWNER_BOOTSTRAP_SECRET`.
  - Permanently sealed once an ADMIN exists; repeated execution blocked.
- **Cryptographic Security**:
  - Argon2id password hashing with constant-time verification.
  - Short-lived JWT access tokens (15 minutes).
  - Cryptographically secure 64-character random refresh tokens stored as SHA-256 hashes in MongoDB.
  - Refresh token rotation with **Token Family Reuse Detection** (revokes entire token family upon reuse).
  - HttpOnly, SameSite, Secure cookies for refresh tokens.
  - Double-submit CSRF cookie protection (`autodesk_csrf` + `X-CSRF-Token`).
  - Progressive account lockout (5 attempts = 15m lockout, 10 attempts = account locked).
  - Single-use, 15-minute expiring password reset tokens.
  - Generic authentication responses preventing account enumeration.
- **Role-Based Access Control (RBAC)**:
  - Centralized policy matrix mapping permissions to `ADMIN`, `MANAGER`, and `STAFF`.
  - Reusable middleware: `authenticate`, `requireActiveUser`, `authorize`, `enforcePermissions`.
  - Guard preventing deactivation, lockout, or role alteration of the last active `ADMIN`.
  - Normal user creation restricted to `MANAGER` and `STAFF` (preventing privilege escalation).
- **User Management APIs**:
  - `GET /api/v1/users`: Paginated list of staff (ADMIN only).
  - `GET /api/v1/users/:id`: Single user profile (ADMIN only).
  - `POST /api/v1/users`: Create MANAGER or STAFF user (ADMIN only).
  - `PATCH /api/v1/users/:id`: Update staff profile (ADMIN only).
  - `PATCH /api/v1/users/:id/status`: Update status with last-admin guard (ADMIN only).
  - `PATCH /api/v1/users/:id/role`: Update role with last-admin guard (ADMIN only).

### Module 02: Customer Registry & KYC Processing (Completed & Verified)

- **Database Models**:
  - `Customer`:
    - Server-controlled unique `customerCode` (format `CUST-YYYYMMDD-XXXX`), uppercase, indexed, collision-resistant.
    - Identity details: `fullName`, `fatherOrGuardianName`, `dateOfBirth`, `customerType` (`INDIVIDUAL` vs `BUSINESS`), `businessName`, `occupation`.
    - Contact coordinates: `primaryPhone` (10-digit Indian mobile, indexed), `alternatePhone`, `email` (normalized lowercase).
    - Dealership address: `houseOrVillage`, `locality`, `street`, `city` (default Sultanpur), `district` (default Sultanpur), `state` (default Uttar Pradesh), `pincode` (6-digit), `addressType`.
    - Privacy-conscious KYC state: `kycStatus` (`NOT_STARTED`, `PENDING`, `VERIFIED`, `REJECTED`, `EXPIRED`), `kycCompletedAt`, `kycReviewedBy` (User ref), `kycRemarks`, `consentRecordedAt`, `consentPurpose`.
    - Sensitive identity proof handling: `aadhaarLastFour` (last 4 digits only; full Aadhaar never stored in database), `panNumberMasked` (masked format `ABCDE****F`; raw PAN never persisted).
    - Lifecycle tracking: `createdBy` (User ref), `updatedBy` (User ref), `isArchived` (boolean, default false, indexed for soft deletion).
  - `CustomerDocument`:
    - `customerId` (ref Customer, indexed), `documentType` (`AADHAAR`, `PAN`, `DRIVING_LICENSE`, `PASSPORT_PHOTO`, `ADDRESS_PROOF`, `OTHER`).
    - `originalFileName`, unique `storageKey` (server-generated with UUID prefix), `mimeType` (`application/pdf`, `image/jpeg`, `image/png`), `fileSize` (enforcing 5 MB limit).
    - `checksum` (SHA-256 digest of file buffer for integrity verification).
    - `documentStatus` (`UPLOADED`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`, `EXPIRED`), `rejectionReason`.
    - `uploadedBy` (User ref), `uploadedAt`, `reviewedBy` (User ref), `reviewedAt`, `expiresAt`.
- **Security & Privacy Architecture**:
  - **Zero Raw Secrets**: Full Aadhaar numbers and raw PAN cards are never stored unmasked in MongoDB.
  - **Private Object Storage**: Documents are uploaded to private S3-compatible storage with AES-256 server-side encryption. Public static folder serving is strictly forbidden.
  - **Presigned URLs**: Access to stored documents is mediated through short-lived presigned download URLs expiring in 900 seconds (15 minutes).
  - **IDOR Protection**: Strict authorization check ensures documents requested belong to the specified `customerId`. Attempting to access Customer A's document via Customer B's URL path yields a 404 error.
  - **Duplicate Phone Guard**: Primary mobile number is checked for collisions; duplicate phone registration returns 409 Conflict unless the user explicitly flags `allowDuplicatePhone: true`.
  - **Audit Logging**: Structured audit records are saved for `CUSTOMER_CREATE`, `CUSTOMER_UPDATE`, `CUSTOMER_ARCHIVE`, `CUSTOMER_KYC_STATUS_CHANGE`, `CUSTOMER_DOC_UPLOAD`, `CUSTOMER_DOC_DOWNLOAD`, `CUSTOMER_DOC_STATUS_CHANGE`, and `CUSTOMER_DOC_DELETE`.
- **Role-Based Access Control (RBAC)**:
  - `ADMIN`: Full access to customer records, KYC status review, document review, customer archiving, and document deletion.
  - `MANAGER`: Customer registration, profile updating, KYC review (`customers:kyc:review`), document viewing, document uploading, and document verification (`documents:review`). Cannot archive customers or delete documents.
  - `STAFF`: Customer registration, profile updating, document viewing, and document uploading. Cannot approve/reject KYC, review documents, archive customers, or delete documents.
- **RESTful API Endpoints (`services/api`)**:
  - `GET /api/v1/customers`: Paginated customer registry with text search and filters (`customerType`, `kycStatus`). Excludes archived records by default.
  - `POST /api/v1/customers`: Register new customer with server-generated code and duplicate phone detection.
  - `GET /api/v1/customers/:id`: Full profile with address, contact, KYC summary, and uploaded documents.
  - `PATCH /api/v1/customers/:id`: Update customer details (protects immutable fields).
  - `PATCH /api/v1/customers/:id/archive`: Soft archive customer record (ADMIN only).
  - `PATCH /api/v1/customers/:id/kyc-status`: Review customer KYC status; requires mandatory remarks on rejection (ADMIN & MANAGER).
  - `POST /api/v1/customers/:customerId/documents`: Multipart upload for identity documents with MIME validation, 5MB limit, and SHA-256 calculation.
  - `GET /api/v1/customers/:customerId/documents`: List uploaded identity documents for customer.
  - `GET /api/v1/customers/:customerId/documents/:documentId`: Single document metadata with IDOR validation.
  - `GET /api/v1/customers/:customerId/documents/:documentId/download`: Generate 15-minute presigned download URL with IDOR validation.
  - `PATCH /api/v1/customers/:customerId/documents/:documentId/status`: Approve or reject document with mandatory reason on rejection (ADMIN & MANAGER).
  - `DELETE /api/v1/customers/:customerId/documents/:documentId`: Delete document from storage and database (ADMIN only).
- **Frontend Customer Registry Suite (`apps/web`)**:
  - `CustomerListPage`: Live customer table, search bar (debounced), category filter (`Individual`, `Business`), KYC filter (`Not Started`, `Pending`, `Verified`, `Rejected`), pagination, and quick view/archive actions.
  - `CustomerDetailPage`: Complete dealership customer view with contact coordinates, registered Sultanpur address, safe identity proofs, KYC review audit card, document vault, and sales integration placeholder.
  - `AddCustomerModal`: Comprehensive registration form supporting individual/business categories, contact details, address defaults, masked Aadhaar/PAN fields, and duplicate phone override handling.
  - `EditCustomerModal`: Modal for updating customer details and address.
  - `KycReviewModal`: Status review modal for managers/admins with validation requiring rejection remarks.
  - `DocumentUploadModal`: Drag-and-drop file upload modal with MIME and 5MB size validation.
  - `DocumentReviewModal`: Document verification modal with required rejection reasons.
  - Navigation: Promoted "Customers & KYC" to live Dealership Registry section in desktop sidebar (`Sidebar.tsx`) and mobile navigation (`MobileNav.tsx`).

### Module 03: Rickshaw Inventory & Supplier Management (Completed & Verified)

- **Database Models**:
  - `Supplier`:
    - Server-controlled unique `supplierCode` (format `SUP-YYYYMMDD-XXXX`), uppercase, collision-resistant.
    - Fields: `supplierType` (`DISTRIBUTOR`, `MANUFACTURER`, `DEALER`, `OTHER`), `companyName`, `contactPerson`, `phone` (10-digit normalized), `alternatePhone`, `email` (normalized lowercase), `address` (street, city, state, pincode), `gstin` (normalized uppercase 15-character format), `notes`, `status` (`ACTIVE`, `INACTIVE`), `createdBy`, `updatedBy`, timestamps.
    - Deletion Guard: Hard deactivation/deletion is strictly prohibited if associated with purchase orders or vehicle inventory.
    - Live Aggregations: Dynamic computation of total purchase orders, lifetime spend, and active stock count without synthetic balances.
  - `VehicleModel` (Master Catalogue):
    - Represents master vehicle make/model configurations rather than individual physical units.
    - Fields: `vehicleType` (`AUTO_RICKSHAW`, `E_RICKSHAW`), `brand`, `modelName`, `variant`, `fuelType` (`ELECTRIC`, `CNG`, `PETROL`, `DIESEL`, `LPG`), `seatingCapacity`, `colourOptions`, `specifications` (structured battery capacity, motor power, engine displacement, mileage, charging time), `description`, `status` (`ACTIVE`, `INACTIVE`), `createdBy`, `updatedBy`, timestamps.
    - Unique compound index on `(brand, modelName, variant, fuelType)`.
    - Deletion Guard: Cannot be deleted if physical inventory units are linked.
  - `PurchaseEntry`:
    - Tracks supplier procurement and bulk inventory receiving.
    - Server-controlled unique `purchaseCode` (format `PUR-YYYYMMDD-XXXX`).
    - Fields: `supplierId`, `invoiceNumber`, `invoiceDate`, `purchaseDate`, `items` (vehicle model, quantity, unit price, tax, total), `subtotal`, `taxAmount`, `additionalCharges`, `totalAmount`, `status` (`ORDERED`, `RECEIVED`, `PARTIALLY_RECEIVED`, `CANCELLED`), `notes`, `createdBy`, `updatedBy`, timestamps.
    - Duplicate Guard: Checks for duplicate `(supplierId, invoiceNumber)` to prevent double billing, supporting explicit administrative overrides.
  - `VehicleInventory` (Individual Physical Rickshaws):
    - Individual unit tracking for physical rickshaws in the Sultanpur showroom/yard.
    - Fields: `stockCode` (unique `VEH-YYYYMMDD-XXXX`), `vehicleModelId`, `purchaseEntryId` (optional for direct intake), `supplierId` (optional), `chassisNumber` (unique uppercase), `engineNumber` (ICE auto-rickshaws, uppercase, sparse/partial index), `motorNumber` (E-rickshaws, uppercase, sparse/partial index), `colour`, `manufacturingYear`, `batteryDetails` (make, capacity, serial numbers for EV models), `chargerSerialNumber`, `stockStatus` (`IN_STOCK`, `RESERVED`, `SOLD`, `DAMAGED`, `RETURNED`), `purchasePrice`, `additionalCosts`, `landedCost` (server-calculated: `purchasePrice + additionalCosts`), `sellingPrice` (optional MSRP/asking price), `location` (default Sultanpur Main Branch), `notes`, `receivedDate`, `createdBy`, `updatedBy`, timestamps.
    - **Sparse Partial Unique Indexes**: `engineNumber` and `motorNumber` enforce uniqueness only when non-empty (`partialFilterExpression: { $type: 'string', $gt: '' }`), completely avoiding collisions on missing/null fields across ICE and EV types.
  - `StockMovement`:
    - Immutable event ledger tracking complete lifecycle history for each vehicle unit.
    - Fields: `vehicleInventoryId`, `fromStatus`, `toStatus`, `reason`, `notes`, `referenceType`, `referenceId`, `performedBy`, `timestamp`.
  - `VehicleDocument`:
    - Document vault for physical rickshaws: `INVOICE`, `RC`, `INSURANCE`, `PUC`, `ROAD_TAX`, `PHOTO`, `OTHER`.
    - Private S3-compatible encrypted storage with SHA-256 integrity checksums and 15-minute presigned download URLs.
- **Strict Stock State Machine**:
  - `IN_STOCK` -> `RESERVED`, `SOLD`, `DAMAGED`, `RETURNED`
  - `RESERVED` -> `IN_STOCK`, `SOLD`
  - `DAMAGED` -> `IN_STOCK`
  - `RETURNED` -> `IN_STOCK`
  - `SOLD` is a terminal state and cannot transition back to `IN_STOCK` through inventory management.
  - Every status transition requires an audit reason and automatically appends an immutable entry to `StockMovement`.
- **Live Aggregation Dashboards & Reports (Zero Mock Data)**:
  - Live MongoDB aggregation pipelines calculate real-time inventory metrics:
    - Total units in stock, reserved, sold, damaged, and returned.
    - Total inventory valuation (aggregate purchase price and landed cost).
    - Breakdown by vehicle type (`AUTO_RICKSHAW` vs `E_RICKSHAW`) and fuel type.
    - Aging stock analysis into 30, 60, and 90+ day buckets.
    - Supplier delivery volume, order counts, and active units in stock.
- **Role-Based Access Control (RBAC)**:
  - `ADMIN`: Full management of suppliers, vehicle models, purchase orders, receiving, inventory status updates, and vehicle document deletion.
  - `MANAGER`: Full management of suppliers, vehicle models, purchase orders, receiving, inventory status updates, and document verification. Cannot delete vehicle documents or suppliers with records.
  - `STAFF`: Read access to suppliers, vehicle models, purchase entries, and inventory. Can download vehicle documents. Cannot create or edit catalogue models, purchase entries, stock movements, or delete documents.
- **Frontend Inventory & Supplier Suite (`apps/web`)**:
  - `SupplierListPage` & `SupplierDetailPage`: Complete supplier management with live purchase order history, active stock counts, and deduplication alerts.
  - `VehicleModelListPage` & `VehicleModelDetailPage`: Catalogue management distinguishing Auto-Rickshaws (fuel/displacement) and E-Rickshaws (batteries/motors).
  - `PurchaseListPage` & `PurchaseDetailPage`: Purchase order tracking with receiving workflows generating physical stock items and duplicate invoice warnings.
  - `InventoryListPage` & `InventoryDetailPage`: Yard and showroom physical inventory tracking with status pills, vehicle specs, battery tracking, stock movement history, and private document vault.
  - `InventoryDashboardPage`: Real-time stock valuation, aging metrics, and category summaries computed directly via MongoDB aggregation.
  - Integrated modals: `AddSupplierModal`, `EditSupplierModal`, `AddVehicleModelModal`, `CreatePurchaseModal`, `ReceiveStockModal`, `DirectStockAddModal`, `UpdateStockStatusModal`, and `VehicleDocUploadModal`.

### Module 04: Sales Management, Vehicle Assignment & GST Invoicing (Completed & Verified)

- **Database Models & Concurrency Protection**:
  - `TaxRule`:
    - Dealership GST master rules categorized by vehicle type (`AUTO_RICKSHAW`, `E_RICKSHAW`, `ALL`), fuel type (`ELECTRIC`, `CNG`, `PETROL`, `DIESEL`, `LPG`, `ALL`), HSN code (`8703`), tax rates (`taxRate`, `cgstRate`, `sgstRate`, `igstRate`), and pricing mode (`TAX_EXCLUSIVE`, `TAX_INCLUSIVE`).
  - `Sale`:
    - Server-controlled unique `saleCode` (format `SALE-YYYYMMDD-XXXX`) and `invoiceNumber` (format `INV-YYYYMMDD-XXXX`).
    - **Concurrency & Double-Sale Prevention**: Partial unique index on `{ vehicleInventoryId: 1 }` with partial filter `{ saleStatus: { $in: ['DRAFT', 'RESERVED', 'CONFIRMED'] } }`. Guarantees at the database level that no physical rickshaw unit can have multiple active sales concurrently.
    - **Immutable Snapshots**: Captures frozen point-of-sale snapshots so subsequent customer/vehicle/tax changes never corrupt historical sales or issued tax invoices:
      - `CustomerBillingSnapshot`: Full name, phone, customer code, address (without sensitive KYC proofs/Aadhaar/PAN).
      - `VehicleSaleSnapshot`: Chassis number, engine/motor number, model name, brand, variant, vehicle type, fuel type, colour, battery details.
      - `DealershipSnapshot`: Sultanpur branch name, legal entity name, address, state (UP, state code 09), phone, email.
      - `TaxRuleSnapshot`: Applied rule name, HSN code, CGST/SGST/IGST rates, intra-state status, pricing mode.
    - **Financial Breakdown**: `vehiclePrice`, `discountAmount`, `taxableAmount`, `cgstAmount`, `sgstAmount`, `igstAmount`, `totalTaxAmount`, `grandTotal`, `downPaymentAmount`, `amountPaidAtSale`, `balanceAmount`, `pricingMode`, `isInterState`.
    - **Module 05 Financing Clean Handoff**: `proposedInstallment` object (`proposedInstallmentCount`, `proposedInstallmentAmount`, `proposedFrequency`, `financedAmount`, `interestRateAnnualPercent`, `installmentPlanNotes`) embedded directly in Sale for clean handoff without implementing installment ledgers or collections.
- **Tax Calculation Engine (`TaxService`)**:
  - Intra-state UP sales (`isInterState: false`, State Code 09): splits GST evenly into CGST (50%) and SGST (50%).
  - Inter-state sales (`isInterState: true`): applies full rate to IGST.
  - Tax-exclusive pricing math: `taxableAmount = vehiclePrice - discount + additionalCharges`, `tax = taxableAmount * (taxRate / 100)`.
  - Tax-inclusive pricing math: `taxableAmount = total / (1 + taxRate / 100)`, `tax = total - taxableAmount`.
  - Strict 2-decimal financial rounding (`round2`) preventing floating-point precision leakage.
- **Sales Workflow & State Machine**:
  - `DRAFT` -> `RESERVED` -> `CONFIRMED` -> `CANCELLED`.
  - **Reservation Workflow**: Locks vehicle unit, sets configurable expiration timestamp (default 48h to 72h). Background cleanup job (`checkAndReleaseExpiredReservations`) automatically releases expired reservations back to `IN_STOCK`.
  - **Confirmation Workflow**: Atomically marks physical inventory unit as `SOLD` and emits an immutable `StockMovement` event ledger entry with invoice reference.
  - **Cancellation Workflow**: Mandatory cancellation reason (minimum 5 characters). Releases reserved vehicle back to `IN_STOCK`. Admin-only permission required if cancelling an already confirmed sale.
- **PDF Tax Invoice Generation (`InvoicePdfService`)**:
  - Clean A4 PDF layout generated server-side using `pdfkit`.
  - Displays Dealership Header, Bill-To Customer Snapshot, Assigned Vehicle Snapshot (Chassis/Engine/Motor/Battery), Itemized Tax Table with HSN code & CGST/SGST breakdown, Payment Details, Terms & Conditions, and Authorized Signatures.
  - Streamed via authenticated, short-lived download endpoint (`GET /api/v1/sales/:id/invoice/download`).
- **Live Aggregation Dashboards (Zero Mock Data)**:
  - Real-time MongoDB aggregation pipeline calculates dealership turnover, cash collected at sale, outstanding balance, total discounts, tax collected breakdown (CGST, SGST, IGST), vehicle type distribution (Auto vs E-Rickshaw), and status counts.
- **Role-Based Access Control (RBAC)**:
  - `ADMIN`: Full access to sales, vehicle reservations, confirmations, cancellations, discount overrides, tax rule management, and invoice downloads.
  - `MANAGER`: Create sales, reserve vehicles, confirm sales, view sales reports, and download invoices. Cannot cancel sales or alter master tax rules.
  - `STAFF`: Create draft sales, view sales lists, and download invoices. Cannot confirm or cancel sales or alter tax rules.
- **Frontend Sales & GST Invoicing Suite (`apps/web`)**:
  - `SalesListPage`: Paginated sales table with search, status filters (Confirmed, Reserved, Draft, Cancelled), payment status badges, and quick PDF invoice download.
  - `CreateSalePage`: 5-step wizard (Customer Selection -> Physical Vehicle Assignment -> GST Pricing & Tax Engine Preview -> Payment Terms & Installment Proposal -> Review & Finalize).
  - `SaleDetailPage`: Comprehensive sale view showing immutable snapshots, HSN tax breakdown, payment summary, reservation countdown, and action modals.
  - `SalesDashboardPage`: Real-time KPI summary cards, tax collection breakdown, vehicle sales breakdown, and recent sales feed.
  - `TaxRuleManagementPage`: Master GST rule manager for Sultanpur branch with active/inactive toggles and rate configurator.
  - Modals: `ReserveVehicleModal`, `ConfirmSaleModal`, `CancelSaleModal`.

### Module 05: Financing, Down Payments, EMI/Installments & Payment Receipts (Completed & Verified)

- **Database Models**:
  - `InstallmentPlan`: Dealership-managed financing contract linked to confirmed sales (`planCode`: `PLAN-YYYYMMDD-XXXX`). Supports `ZERO_INTEREST`, `FLAT_RATE`, and `REDUCING_BALANCE` methods with `WEEKLY`, `BIWEEKLY`, and `MONTHLY` frequencies, restructuring history, and strict state machine (`DRAFT`, `ACTIVE`, `OVERDUE`, `COMPLETED`, `DEFAULTED`, `CANCELLED`).
  - `Installment`: Individual scheduled EMI entries (`UPCOMING`, `DUE`, `PARTIALLY_PAID`, `PAID`, `OVERDUE`, `WAIVED`) with principal/interest breakdown, remaining balance tracking, and waiver metadata.
  - `Payment`: Immutable receipt ledger (`paymentCode`, unique `receiptNumber` `RCPT-YYYYMMDD-XXXX`, sparse unique `idempotencyKey`) capturing `CASH`, `UPI`, `BANK_TRANSFER`, and `CHEQUE` transactions, purpose, reversals, and references.
  - `PaymentAllocation`: Link table recording FIFO allocation of payments across multiple installments, supporting deterministic reversal rollbacks.
  - `FinancialAudit`: Append-only audit log for plan creations, activations, restructures, collections, waivers, and reversals.
- **Financial & Scheduling Engines (`services/api/src/modules/finance`)**:
  - `InstallmentService`: Exact 2-decimal rounding (`round2`), final-installment rounding absorption, calendar-safe month-end progression (`Jan 31 -> Feb 28`), and atomic plan restructuring.
  - `PaymentService`: Transactional payment collection (`withTransaction` supporting both MongoDB replica sets and standalone test/dev instances), duplicate idempotency protection, FIFO overdue-first allocation, overpayment prevention, `Sale.amountPaidAtSale` and `balanceAmount` reconciliation, and atomic payment reversal rollback.
  - `InstallmentSchedulerService`: Idempotent overdue marking job updating past-due installments and plan statuses.
  - `PaymentReceiptPdfService`: Server-side A4 PDF payment receipt generator (`pdfkit`) with dealership branding, customer/vehicle metadata, installment allocation table, reversal notice banner if reversed, and signature blocks.
- **Role-Based Access Control (RBAC)**:
  - `ADMIN`: Full access including payment reversals, installment waivers, and plan restructuring.
  - `MANAGER`: Plan creation, activation, payment collection, receipt downloads, overdue sync, and reporting.
  - `STAFF`: Read financing/installments, collect payments, and download official PDF receipts.
- **Frontend Financing & Receipts Suite (`apps/web`)**:
  - `FinanceDashboardPage`: Live portfolio KPIs (total financed, collected, outstanding, overdue receivables), mode breakdown, and overdue status sync trigger.
  - `FinancingListPage` & `FinancingDetailPage`: Filterable EMI contracts list, full repayment schedule table, restructuring & waiver modals, and integrated payment collection.
  - `PaymentHistoryPage`: Immutable receipt ledger with PDF receipt downloads and ADMIN payment reversal modal.
  - `OverdueInstallmentsPage` & `FinancialReportsPage`: Overdue customer contact recovery queue and date-range daily collections breakdown.
  - Integrated into `SaleDetailPage` (`CreateFinancingPlanModal` and `CollectPaymentModal`).

---

## Automated Test Results

### Summary: 28 Vitest Suites (221 Tests Passed) + 1 Playwright E2E Suite (3 End-to-End Chrome Workflows Passed) — 100% Pass Rate

#### Backend API Suite (`services/api`) — 153 Tests Passed:

- `src/tests/phase07bOperations.test.ts` (9 tests passed — Phase 07B):
  - **HIGH-05**: Automates `OVERDUE_INSTALLMENTS_SWEEP` & `EXPIRED_RESERVATIONS_SWEEP` under `Asia/Kolkata` day boundaries (even when host `TZ=UTC`), keeps `PAID`/`WAIVED` untouched, guarantees repeated idempotency with zero duplicate audit logs, handles month-end progression (`Jan 31 -> Feb 28`), releases expired reservations atomically without touching `CONFIRMED` sales, prevents dual-instance execution via `SchedulerLock`, recovers expired locks, retries failed runs with redacted `SchedulerExecution` logs, and stops gracefully.
  - **HIGH-06**: Validates `SMTP`/`SES`/`test` env configs (`test` rejected in production), enforces `EMAIL_TIMEOUT_MS`, executes bounded retries on transient errors while short-circuiting permanent `535 EAUTH` rejections, keeps reset tokens out of logs, returns identical generic `/auth/forgot-password` responses, and deletes undelivered reset tokens with `503` if dispatch fails.
  - **MEDIUM-01 & Dealership Legal Guard**: Verifies production startup aborts before HTTP `listen` on DB connection or standalone non-replica-set failures, shuts down scheduler → HTTP → MongoDB cleanly, separates `/health/live` (`200`) from `/health/ready` (`503`) during DB outages without leaking URIs, and validates `TaxService.isDealershipLegalConfigured()`.

- `src/tests/securityIntegrityPatch.test.ts` (7 tests passed — Phase 07A):
  - **CRITICAL-01**: Production `envSchema` enforces explicit non-default ≥ 32-char secrets (`JWT_SECRET`, `REFRESH_TOKEN_SECRET`, `COOKIE_SECRET`, `OWNER_BOOTSTRAP_SECRET`) and rejects open `TRUST_PROXY=true`.
  - **CRITICAL-02**: `authenticate()` validates active unrevoked `Session` family in MongoDB; rejects tokens immediately after logout, session revocation, token reuse termination, expiry, or DB outage.
  - **CRITICAL-03**: `PaymentService.collectPayment()` strictly isolates `targetInstallmentIds` by `installmentPlanId`, `saleId`, `customerId`, non-PAID/WAIVED status, and rejects duplicates without partial mutations.
  - **HIGH-01**: `InstallmentService.restructurePlan()` preserves `SUM(Installment.remainingAmount) === plan.outstandingAmount` without double-counting retained partial installments.
  - **HIGH-02**: `InstallmentService.waiveInstallment()` reconciles parent `Sale.balanceAmount`, `Sale.waivedAmount`, and `Sale.paymentStatus` transactionally without inflating cash `amountPaidAtSale`.
  - **HIGH-03 & HIGH-04**: Transactional `SalesService` concurrency guards (`reserveVehicleForSale`, `confirmSale`, `cancelSale`) + atomic MongoDB `Counter` IST sequence allocation (`PAY`, `RCPT`, `PLAN`, `INV`, `SALE`).
  - **HIGH-07**: Explicit `TRUST_PROXY` proxy resolution and env-wired `LOGIN_RATE_LIMIT_MAX` / `RATE_LIMIT_MAX_REQUESTS` enforcement.
- `src/tests/financialAudit.test.ts` (6 tests passed — Module 06D):
  - Enforces ADMIN-only `finance:audit:read` authorization across `/audit/financial`, `/audit/financial/dashboard`, `/audit/financial/export`, and `/audit/financial/:id` (401 unauthenticated, 403 STAFF & MANAGER).
  - Query/date validation (rejects invalid IDs, inverted ranges, >366-day ranges, export >2000 limit) and clean empty-dataset aggregation.
  - All filters (`action`, `entityType`, `saleId`, `customerId`, `paymentId`, `installmentId`, `installmentPlanId`, `performedBy`, IST date range, regex-escaped search), sorting, pagination, and live MongoDB `$facet` dashboard metrics distinguishing audit event counts from audited monetary volumes.
  - Graceful hydration of deleted/missing actor & entity references, before/after `fieldDiffs` comparison, recursive redaction of sensitive credentials/PII, formula-safe RFC 4180 CSV export logging `FINANCIAL_AUDIT_EXPORT` non-recursively to `AuditLog`, and append-only immutability preserving `Payment` records untouched.
- `src/tests/audit.test.ts` (5 tests passed — Module 06C):
  - Enforces ADMIN-only `audit:read` authorization across `/audit/security`, `/audit/security/summary`, `/audit/security/export`, and `/audit/security/:id` (401 unauthenticated, 403 STAFF & MANAGER).
  - Server-side pagination, sorting, date ranges, filters (`action`, `performedByUserId`, `targetEntity`, `targetEntityId`, `status`, `search`), and graceful deleted/anonymous actor hydration.
  - Live MongoDB `$facet` summary aggregation across auth failures, token reuse, user management, Customer KYC, Vehicle, and Vault events.
  - Recursive sensitive metadata redaction (`password`, `refreshToken`, `csrfToken`, `signedUrl`, `aadhaarNumber`, `panNumber`, `storageKey`), CSV formula-injection neutralization, RFC 4180 escaping, non-recursive `AUDIT_LOG_EXPORT` logging, and append-only Mongoose/HTTP immutability.
- `src/tests/vault.test.ts` (7 tests passed — Module 06B):
  - Valid PDF/PNG/JPEG vault uploads with server `DOC-YYYYMMDD-XXXXXX` codes, SHA-256 duplicate detection (`allowDuplicate` override), magic-byte/extension/size rejection, and atomic S3 cleanup on DB write failure.
  - Unified live aggregation across `VaultDocument`, `CustomerDocument` (Customer KYC), and `VehicleDocument` preserving existing document IDs, checksums, and storage keys without duplication.
  - Review workflow (`UNDER_REVIEW`, `APPROVED`, `REJECTED` mandatory remarks, `EXPIRED`) with append-only `reviewHistory`, soft archive & restore across sources, ADMIN-only permanent S3+DB deletion, cross-customer IDOR guards, presigned downloads, audit events, and Customer KYC regression checks.
- `src/tests/storage.test.ts` (12 tests passed — Module 06A):
  - Binary magic-byte (`%PDF-`, JPEG `FF D8 FF`, PNG `89 50 4E 47`), extension/MIME mismatch, empty-file, and >5 MB upload rejection with exact server-side SHA-256 verification.
  - Real AWS SDK v3 `PutObjectCommand` (`AES256` and `aws:kms` + `SSEKMSKeyId`), `HeadBucketCommand` health check, `ResponseContentDisposition: attachment` presigned URLs, missing credentials 503 enforcement in dev/production, test-only isolated storage, and signed URL/key log redaction.
  - End-to-end API JPEG upload byte verification, DB-failure S3 object cleanup rollback, and IDOR cross-customer download prevention.

0. `src/tests/finance.test.ts` (15 tests passed):
   - Financing plan lifecycle: creation in DRAFT, rejection when down payment covers/exceeds grand total, activation and installment schedule generation, interest math accuracy (`ZERO_INTEREST`, `FLAT_RATE`, `REDUCING_BALANCE`) with final-installment rounding absorption.
   - Installment waiver adjustment by ADMIN and rejection for STAFF/MANAGER.
   - Atomic payment collection with FIFO overdue-first allocation and overpayment rejection.
   - Duplicate submission protection via `idempotencyKey` returning the original payment receipt cleanly.
   - Payment reversal by ADMIN restoring installment balances, sale `balanceAmount`, and plan `outstandingAmount`.
   - Scheduled overdue detection job marking past-due installments and updating plan status to `OVERDUE`.
   - Real-time MongoDB aggregations for financial dashboard, daily collections, and overdue reports.
   - A4 PDF receipt generation and streaming download, plus strict RBAC checks across ADMIN, MANAGER, and STAFF.
1. `src/tests/sales.test.ts` (13 tests passed):
   - Tax calculation math: intra-state (UP 09: CGST 50% + SGST 50%) vs inter-state (IGST 100%), tax-exclusive vs tax-inclusive math.
   - Live tax preview calculation endpoint accessible to authenticated staff.
   - Customer eligibility checks (active customer search, archived customer sale rejection).
   - Physical vehicle eligibility checks (rejects sale creation for SOLD or DAMAGED vehicles).
   - Full payment sale workflow: STAFF creates draft sale, double-sale prevention verifies duplicate draft/reservation rejection, reservation locking, confirmation transitioning vehicle to `SOLD`.
   - Installment sale creation with valid `proposedInstallment` handoff object.
   - Double-sale prevention enforcing unique vehicle assignment on active sales.
   - Sale cancellation releasing vehicle back to `IN_STOCK`.
   - Admin-only cancellation restriction on `CONFIRMED` sales.
   - Sales dashboard live aggregation metrics (turnover, tax collections, vehicle sales).
   - A4 Tax Invoice PDF generation and authenticated streaming download with IDOR protection.
   - Tax rule CRUD operations and default CGST/SGST/IGST rate derivation.
   - Centralized RBAC enforcement across sales, reservations, confirmations, cancellations, and tax rules.
2. `src/tests/supplier.test.ts` (5 tests passed):
   - Supplier registration with normalized uppercase code (`SUP-YYYYMMDD-XXXX`).
   - Phone and GSTIN format validation and deduplication checks.
   - Deactivation guard preventing deletion of suppliers with active purchase records.
   - Dynamic aggregation metrics calculation (orders, lifetime spend, active units).
   - Soft deactivation and reactivation workflows.
3. `src/tests/inventory.test.ts` (11 tests passed):
   - VehicleModel catalogue creation with unique compound index (`brand, modelName, variant, fuelType`).
   - Distinction between ICE Auto-Rickshaw specs and EV E-Rickshaw battery/motor specs.
   - Purchase order creation with duplicate invoice detection (`supplierId, invoiceNumber`).
   - Stock receiving workflow creating individual `VehicleInventory` physical units and initial `StockMovement` logs.
   - Server-side landed cost calculation (`purchasePrice + additionalCosts`).
   - Sparse partial unique index enforcement on `engineNumber` and `motorNumber` (no collisions on empty strings).
   - Strict status transition state machine enforcement (`IN_STOCK` -> `RESERVED`, `DAMAGED`, `RETURNED`; invalid transitions blocked with 400).
   - Document upload to private S3 storage with SHA-256 checksums and 15-minute presigned download URLs.
   - Real-time MongoDB aggregation for inventory dashboard (valuation, status breakdowns, aging buckets).
   - Guard preventing deletion of vehicle models with existing inventory.
   - RBAC enforcement (STAFF blocked from stock mutation, permitted to view inventory and download documents).
4. `src/tests/customer.test.ts` (28 tests passed):
   - Customer Registration & Validation:
     - Allows STAFF to create customer with server-generated unique code and masked identity numbers.
     - Rejects customer creation if primary phone is not a valid 10-digit Indian mobile number.
     - Rejects registration if alternate phone is identical to primary phone.
     - Rejects BUSINESS customer creation without a business name.
     - Prevents client from tampering with `customerCode` or `kycStatus` during creation.
     - Detects duplicate primary phone and returns 409 Conflict when `allowDuplicatePhone` is false.
     - Allows duplicate primary phone when `allowDuplicatePhone` is explicitly true.
   - Customer Listing & Search:
     - Lists active customers and excludes archived records by default.
     - Filters customers by `customerType` (`INDIVIDUAL` vs `BUSINESS`).
     - Filters customers by `kycStatus`.
     - Searches by name, phone, or code.
   - Customer Updates & Archival:
     - Allows STAFF to update customer contact and address details.
     - Forbids STAFF and MANAGER from archiving customers (Admin only; returns 403).
     - Allows ADMIN to archive customer.
   - KYC Status Review:
     - Forbids STAFF from reviewing or approving customer KYC (403 Forbidden).
     - Allows MANAGER to verify KYC and records reviewer metadata.
     - Requires mandatory remarks when rejecting KYC (422 Unprocessable Entity).
     - Allows rejecting KYC with valid remarks.
   - Document Upload & Storage:
     - Allows STAFF to upload identity document and auto-transitions customer KYC from `NOT_STARTED` to `PENDING`.
     - Rejects uploads with forbidden MIME types like executable or plain text (400 Bad Request).
     - Rejects files exceeding 5MB limit.
     - Handles object storage failure gracefully with 500 error without corrupting state.
   - IDOR Prevention & Document Access Control:
     - Generates short-lived presigned download URL for customer's own document (expires in 900s).
     - Strictly prevents IDOR: requesting Customer A document under Customer B route returns 404.
     - Allows MANAGER to review and approve document.
     - Forbids STAFF from reviewing or updating document status (403 Forbidden).
     - Forbids STAFF and MANAGER from deleting customer documents (Admin only; returns 403).
     - Allows ADMIN to delete customer document.
5. `src/tests/auth.test.ts` (13 tests passed):
   - Owner Bootstrap: creates first owner, and rejects repeated owner initialization.
   - Owner can log in with valid credentials and receives HttpOnly refresh cookie & CSRF cookie.
   - Incorrect password is rejected with generic error (preventing enumeration).
   - Inactive user cannot log in (403 Forbidden).
   - Locked account cannot log in (403 Forbidden).
   - Unauthenticated requests receive 401.
   - Expired access tokens are rejected.
   - Valid refresh token rotates correctly and provides new access token.
   - Old refresh token cannot be reused, and reuse revokes entire token family.
   - Logout revokes the session and clears cookies.
   - Password reset tokens are single-use and invalidate sessions upon reset.
   - User enumeration is prevented in forgot-password.
   - CSRF protection blocks state-changing cookie requests without matching X-CSRF-Token.
6. `src/tests/rbac.test.ts` (9 tests passed):
   - STAFF cannot access ADMIN user management endpoints (receives 403).
   - MANAGER cannot access ADMIN user management endpoints (receives 403).
   - ADMIN can list users successfully.
   - ADMIN can create a MANAGER or STAFF user.
   - Cannot create an ADMIN user via normal user creation endpoint (prevents privilege escalation).
   - STAFF cannot modify roles or user status (403 Forbidden).
   - Deactivated user loses access immediately on subsequent requests.
   - Last active ADMIN cannot be deactivated or locked (400 Bad Request).
   - Last active ADMIN cannot have their role changed to MANAGER or STAFF (400 Bad Request).
7. `src/tests/health.test.ts` (3 tests passed):
   - `/health/live` liveness probe.
   - `/health` full health check with database and storage status.
   - `/api/v1/health` versioned prefix mirror.
8. `src/tests/logger.test.ts` (4 tests passed):
   - Aadhaar number (12-digit) masking in text.
   - PAN card number masking in text.
   - Bearer token masking in text.
   - Recursive object credential redaction (passwords, tokens, document payloads).
9. `src/tests/env.test.ts` (3 tests passed):
   - Valid configuration parsing.
   - Required MONGODB_URI validation.
   - Minimum JWT_SECRET length enforcement.
10. `src/tests/apiResponse.test.ts` (2 tests passed):
    - 404 standard error envelope.
    - API root service descriptor.

#### Frontend Web Suite (`apps/web`) — 68 Tests Passed:

- `src/tests/phase07bFrontend.test.tsx` (6 RTL + jsdom tests passed — Phase 07B):
  - **MEDIUM-02**: Verifies 30s default JSON and 60s PDF/CSV `AbortController` timeouts throwing `REQUEST_TIMEOUT`, listener cleanup on external `AbortSignal`, zero auto-retry on timed-out non-idempotent payment mutations, and `CollectPaymentModal` read-only `Verify Payment Status` reconciliation UI.
  - **MEDIUM-04**: Verifies deep-linked `/?view=reset-password&token=...` route hydration, `React.lazy()` + `Suspense` route rendering, and preserved RBAC navigation restrictions.

- `src/tests/financialAudit.test.tsx` (4 RTL + jsdom & validation tests passed):
  - `financialAuditQuerySchema`, `financialAuditDashboardQuerySchema`, and `financialAuditExportQuerySchema` validation plus ADMIN-only `finance:audit:read` checks.
  - `FinancialAuditPage` access denial for MANAGER/STAFF (zero API calls) and hidden `Sidebar` link, ADMIN KPI & INR volume rendering, Change History Inspector before/after table with entity navigation, CSV export trigger, empty, and error states.
- `src/tests/audit.test.tsx` (4 RTL + jsdom & validation tests passed):
  - `securityAuditQuerySchema` and `securityAuditExportQuerySchema` validation plus ADMIN-only `audit:read` RBAC checks.
  - `SecurityAuditPage` access denial for MANAGER/STAFF (with zero API calls fired), live KPI dashboard rendering, expandable metadata inspector, details modal, CSV export trigger, pagination, empty, and error states.
- `src/tests/vault.test.tsx` (4 RTL + jsdom & validation tests passed):
  - `vaultDocumentUploadBodySchema`, `vaultDocumentReviewSchema`, and `vaultDocumentQuerySchema` validation.
  - Centralized RBAC permissions (`documents:read`, `documents:upload`, `documents:review`, `documents:archive`, `documents:delete`) for `ADMIN`, `MANAGER`, and `STAFF`.
  - `DocumentVaultPage` live KPIs, document listing, ADMIN action visibility, STAFF UI restriction verification, and Upload modal behavior.

0. `src/tests/authClient.test.tsx` (6 RTL + jsdom tests passed):
   - In-memory access token storage (never `localStorage`) and single-flight deduplication across concurrent `401` refreshes.
   - Safe termination + `sessionExpiredHandler` callback when refresh fails (preventing infinite loops).
   - Authenticated Invoice & Payment Receipt PDF blob downloads with 401 refresh-retry and zero `localStorage` usage.
   - `Sidebar` regression check ensuring `customer-detail` highlights only `Customers & KYC`, and `STAFF` hides `Finance & EMI` / `User Management`.
   - `CustomerDetailPage` live Sales, Financing Plans, and Payment Receipts rendering.
1. `src/tests/finance.test.ts` (9 tests passed):
   - Financing plan creation validation (`ZERO_INTEREST`, `FLAT_RATE`, `REDUCING_BALANCE`, restructuring reason constraints).
   - Payment collection validation (`CASH` vs `UPI`/`BANK_TRANSFER` mandatory `transactionReference`), reversal & installment waiver reason validation.
   - Centralized RBAC permissions matrix checks across `ADMIN`, `MANAGER`, and `STAFF` for financing plans, installments, collections, and reversals.
1. `src/tests/sales.test.ts` (12 tests passed):
   - Tax rule creation validation (EV 5% rate, negative/excess rate rejection).
   - Full payment sale schema validation with positive price and discount boundaries.
   - Discount threshold validation (rejects discount > base vehicle price).
   - Installment sale validation requiring `DOWN_PAYMENT_INSTALLMENT` payment plan and `proposedInstallment` object.
   - Sale action schemas (reservation hours limits 1-720h, confirmation payment details, cancellation min 5-character reason).
   - Centralized RBAC permission checks across ADMIN, MANAGER, and STAFF for sales, reservations, confirmations, cancellations, reports, and tax rules.
1. `src/tests/inventory.test.ts` (10 tests passed):
   - Enforces RBAC permissions for Inventory, Suppliers, and Catalogue across ADMIN, MANAGER, and STAFF.
   - Validates supplierCreateSchema enforces Indian 10-digit phone and valid GSTIN format.
   - Enforces vehicleModelCreateSchema requires fuelType and model specs.
   - Validates purchaseEntryCreateSchema requires non-empty items array and positive quantities/prices.
   - Validates receiveVehicleUnitSchema enforces unique chassisNumber and correct engine/motor rules.
   - Enforces vehicleStockStatusUpdateSchema requires mandatory reason (min 3 chars).
   - Validates singleVehicleStockCreateSchema handles direct stock intake.
   - Validates GSTIN uppercase transformation and checksum format regex.
   - Tests inventory state machine transition rules (`IN_STOCK` to `RESERVED`, `DAMAGED`, `RETURNED`).
   - Validates vehicleDocumentUploadBodySchema enforces allowed document types.
1. `src/tests/customer.test.ts` (7 tests passed):
   - Enforces RBAC permissions for Customer and Document operations across ADMIN, MANAGER, and STAFF.
   - Validates customerCreateSchema enforces Indian phone and pincode formatting.
   - Requires businessName when customerType is BUSINESS.
   - Enforces that alternatePhone must not match primaryPhone.
   - Requires remarks when rejecting KYC status.
   - Requires rejectionReason when rejecting a customer document.
   - Validates customerUpdateSchema allows partial updates and validates phone if provided.
1. `src/tests/auth.test.ts` (4 tests passed):
   - Enforces centralized permission rules for ADMIN, MANAGER, and STAFF.
   - Validates password complexity regex.
   - Validates login schema rejects invalid emails and normalizes casing.
   - Validates createUserSchema strictly rejects ADMIN role.
1. `src/tests/components.test.ts` (2 tests passed):
   - Validates environment variable fallback.
   - Validates supported theme modes.

#### Browser End-to-End Suite (`e2e/autodesk.spec.ts` via Playwright Chrome) — 3 Workflows Passed:

1. Owner bootstrap, invalid/valid login, `localStorage` absence, page reload session persistence via HttpOnly cookies, and transparent token refresh on missing/expired `accessToken`.
2. Customer registration, `Sidebar` active-state regression verification, and `CustomerDetailPage` live sales/financing/payment integration.
3. End-to-end Supplier → Vehicle Model → Direct Stock Intake → Installment Sale Creation & Confirmation → Tax Invoice PDF Download (`%PDF` verified) → Financing Plan Searchable Selector → EMI Payment Collection → Payment Receipt PDF Download (`%PDF` verified) → Encrypted S3 Document Vault Upload, Approval, Archive & Restore → Admin Security Audit Dashboard, Filters, Details Modal & CSV Export → Admin Financial Audit Trail, Diff Inspector & CSV Export → Manager/Staff Creation, Logout & RBAC Verification (UI + direct API 403 checks across Security & Financial Audit).

---

## Build, Lint & Code Quality Verification

- **TypeScript (`npm run build`)**: 0 errors across `@autodesk/shared-types`, `@autodesk/validation`, `@autodesk/api`, and `@autodesk/web`.
- **ESLint (`npm run lint`)**: 0 errors, 0 warnings across all workspaces.
- **Prettier (`npm run format:check`)**: All files conform to Prettier code formatting rules.

---

## Known External Dependencies & Limitations (Stage 07C Status: NO-GO Until Unblocked)

See full operational artifacts:

- [Deployment Runbook](./docs/DEPLOYMENT_RUNBOOK.md)
- [Backup & Recovery Runbook](./docs/BACKUP_AND_RECOVERY_RUNBOOK.md)
- [Phase 09 Infrastructure Plan & Cost Assessment](./docs/PHASE_09_INFRASTRUCTURE_PLAN.md)
- [Phase 09B Atlas Staging Report](./docs/PHASE_09B_ATLAS_STAGING_REPORT.md)
- [Phase 09B Transaction Verification Report](./docs/PHASE_09B_TRANSACTION_VERIFICATION.md)
- [Phase 09B Backup Readiness Report](./docs/PHASE_09B_BACKUP_READINESS.md)
- [Phase 09 Disaster Recovery Report](./docs/PHASE_09_DISASTER_RECOVERY_REPORT.md)
- [Staging Verification Report](./docs/STAGING_VERIFICATION_REPORT.md)
- [Staging Acceptance Report (Phase 08 / Phase 09)](./docs/STAGING_ACCEPTANCE_REPORT.md)
- [Phase 09C Infrastructure Plan](./docs/PHASE_09C_INFRASTRUCTURE_PLAN.md)
- [Phase 09C Cost Estimate](./docs/PHASE_09C_COST_ESTIMATE.md)
- [Phase 09C Owner Approval Checklist](./docs/PHASE_09C_OWNER_APPROVAL_CHECKLIST.md)
- [Phase 10 Business Requirement Audit](./docs/AUTODESK_BUSINESS_REQUIREMENT_AUDIT.md)
- [Phase 11 Staging Readiness Report](./docs/PHASE_11_STAGING_READINESS_REPORT.md)
- [Phase 11A Git Change Inventory](./docs/PHASE_11A_GIT_CHANGE_INVENTORY.md)
- [Phase 11A Pre-Staging Hardening Report](./docs/PHASE_11A_HARDENING_REPORT.md)
- [Production Go / No-Go Checklist](./docs/PRODUCTION_GO_NO_GO_CHECKLIST.md)

1. **MongoDB Atlas Replica-Set & Cloud PITR Backup (`BLOCKED`)**: Production requires replica-set/mongos transactions (`verifyReplicaSetSupport()`) and Atlas PITR continuous backups; local dev daemon is `standalone`. Live Atlas staging verification on `2026-12-21` failed TLS handshake on 2/3 shard nodes from dynamic workstation IP (`ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR`), confirming the need for static-IPv4 Mumbai staging compute. Local isolated `mongodump` + `mongorestore` drill (`npm run verify:restore-drill`) passed across all 19 core collections (+ `taxrules`) in `4,404 ms` with both `ZERO_INTEREST` and `FLAT_RATE` (`financedInterestAmount`) reconciliation; Atlas `M10+` PITR drill remains blocked pending provisioning.
2. **Real Private S3/R2/MinIO Bucket Verification (`BLOCKED`)**: `STORAGE_ACCESS_KEY_ID` / `STORAGE_SECRET_ACCESS_KEY` / staging bucket are not provisioned; live `HeadBucket`, SSE verification, presigned download, and S3 versioning recovery remain blocked until staging credentials exist (`npm run verify:staging -- --strict`).
3. **Production Email Provider Cutover (`BLOCKED`)**: `SmtpEmailAdapter` (`nodemailer`) and `SesEmailAdapter` (`@aws-sdk/client-sesv2`) are ready; live SMTP/SES staging delivery and SPF/DKIM/DMARC verification remain blocked pending staging credentials (`npm run verify:staging -- --strict --test-recipient=...`).
4. **Dealership Legal & CA/GST Review (`BLOCKED`)**: Verified real `DEALERSHIP_LEGAL_NAME`, `DEALERSHIP_ADDRESS`, `DEALERSHIP_GSTIN`, and formal CA/GST practitioner review of HSN classification, tax rates, and invoice cancellation/credit notes are required before live invoicing.

---

## Pending Modules Roadmap

- [x] **Module 01**: Complete Authentication & Role-Based Access Control (Completed & Verified).
- [x] **Module 02**: Customer Registry & KYC Processing (Completed & Verified).
- [x] **Module 03**: Rickshaw Inventory & Supplier Management (Completed & Verified).
- [x] **Module 04**: Sales Management, Vehicle Assignment & GST Invoicing (Completed & Verified).
- [x] **Module 05**: Financing, Down Payments, EMI/Installments & Payment Receipts (Completed & Verified).
- [x] **Module 06**: Encrypted Document Vault & Dealership Audit Logs (**Completed & Verified**: Phase 06A S3 Hardening, Phase 06B Document Vault, Phase 06C Security Audit Dashboard, Phase 06D Financial Audit Trail).
- [x] **Phase 07A**: Critical Security & Financial Integrity Patch Sprint (**Completed & Verified**: CRITICAL-01..03, HIGH-01..04, HIGH-07 resolved & regression-tested).
- [x] **Phase 07B**: Production Operations, Automation & Infrastructure Readiness (**Completed & Verified**: HIGH-05 Scheduler & Distributed Locks, HIGH-06 SMTP/SES Email Provider, MEDIUM-01 DB Startup/Readiness/Shutdown Safety, MEDIUM-02 Frontend API Timeouts & Payment Timeout Reconciliation, MEDIUM-04 Route Code Splitting).
- [ ] **Phase 07C**: Live Infrastructure Verification, Cloud Backup Drills & Legal/GST Sign-off (**Verification Harness & Runbooks Complete; Current Verdict: NO-GO** — live cloud Atlas/S3/SES credentials & CA approval blocked).
- [ ] **Phase 08**: Controlled Staging Deployment & Operational Acceptance (**Staging Decision: NOT ACCEPTED / `BLOCKED`** — awaiting external Atlas replica-set, private S3/R2/MinIO bucket, SMTP/SES staging credentials, two staging API instances, and owner/CA GST approvals).
- [ ] **Phase 09**: External Infrastructure Provisioning & Staging Unblock (**Phase 09A/09C Plans & Cost Estimates Complete; Phase 09B Code/TLS Isolation/19-Collection Index Audit Complete; Live Atlas M10 `ap-south-1`, S3, SES & Compute `BLOCKED`** awaiting owner provisioning authorization, cloud secrets, approved QA inbox, and CA/GST review).
- [x] **Phase 10**: Critical Business Workflow, Financial Accounting, Unified Buyer Profile, Register Reports & Mobile UX Remediation (**Completed & Locally Verified** — `41` modified + `4` new code/test files uncommitted awaiting owner commit authorization).
- [x] **Phase 11 & 11A**: Staging Readiness Audit, Git Change Inventory & Pre-Staging Hardening (**Completed Locally** — `COOKIE_SECRET`/`OWNER_BOOTSTRAP_SECRET` 32-char prod enforcement + secret redaction, `CORS_ORIGIN` HTTPS validation, `TRUST_PROXY` proxy-topology enforcement, `.env.example` alignment, and 19-collection + `financedInterestAmount` restore drill verification; **Staging Deployment remains `NO-GO`** pending owner approvals & cloud provisioning).
