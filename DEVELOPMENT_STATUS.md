# AutoDesk Dealership Management System — Development Status

## Project Metadata

- **Branch**: Sultanpur, Uttar Pradesh, India
- **Dealership Profile**: Auto-Rickshaw & E-Rickshaw Dealership
- **Authorized Users**: 2–3 Staff (Owner/Admin, Manager, Staff)
- **Current Phase**: Module 02 Complete & Verified (Phase 0 Foundation + Module 01 Auth & RBAC + Module 02 Customer Registry & KYC Processing)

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

---

## Automated Test Results

### Summary: 10 Test Files, 75 Tests Executed, 75 Tests Passed (100% Pass Rate)

#### Backend API Suite (`services/api`) — 62 Tests Passed:

1. `src/tests/customer.test.ts` (28 tests passed):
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
2. `src/tests/auth.test.ts` (13 tests passed):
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
3. `src/tests/rbac.test.ts` (9 tests passed):
   - STAFF cannot access ADMIN user management endpoints (receives 403).
   - MANAGER cannot access ADMIN user management endpoints (receives 403).
   - ADMIN can list users successfully.
   - ADMIN can create a MANAGER or STAFF user.
   - Cannot create an ADMIN user via normal user creation endpoint (prevents privilege escalation).
   - STAFF cannot modify roles or user status (403 Forbidden).
   - Deactivated user loses access immediately on subsequent requests.
   - Last active ADMIN cannot be deactivated or locked (400 Bad Request).
   - Last active ADMIN cannot have their role changed to MANAGER or STAFF (400 Bad Request).
4. `src/tests/health.test.ts` (3 tests passed):
   - `/health/live` liveness probe.
   - `/health` full health check with database and storage status.
   - `/api/v1/health` versioned prefix mirror.
5. `src/tests/logger.test.ts` (4 tests passed):
   - Aadhaar number (12-digit) masking in text.
   - PAN card number masking in text.
   - Bearer token masking in text.
   - Recursive object credential redaction (passwords, tokens, document payloads).
6. `src/tests/env.test.ts` (3 tests passed):
   - Valid configuration parsing.
   - Required MONGODB_URI validation.
   - Minimum JWT_SECRET length enforcement.
7. `src/tests/apiResponse.test.ts` (2 tests passed):
   - 404 standard error envelope.
   - API root service descriptor.

#### Frontend Web Suite (`apps/web`) — 13 Tests Passed:

1. `src/tests/customer.test.ts` (7 tests passed):
   - Enforces RBAC permissions for Customer and Document operations across ADMIN, MANAGER, and STAFF.
   - Validates customerCreateSchema enforces Indian phone and pincode formatting.
   - Requires businessName when customerType is BUSINESS.
   - Enforces that alternatePhone must not match primaryPhone.
   - Requires remarks when rejecting KYC status.
   - Requires rejectionReason when rejecting a customer document.
   - Validates customerUpdateSchema allows partial updates and validates phone if provided.
2. `src/tests/auth.test.ts` (4 tests passed):
   - Enforces centralized permission rules for ADMIN, MANAGER, and STAFF.
   - Validates password complexity regex.
   - Validates login schema rejects invalid emails and normalizes casing.
   - Validates createUserSchema strictly rejects ADMIN role.
3. `src/tests/components.test.ts` (2 tests passed):
   - Validates environment variable fallback.
   - Validates supported theme modes.

---

## Build, Lint & Code Quality Verification

- **TypeScript (`npm run build`)**: 0 errors across `@autodesk/shared-types`, `@autodesk/validation`, `@autodesk/api`, and `@autodesk/web`.
- **ESLint (`npm run lint`)**: 0 errors, 0 warnings across all workspaces.
- **Prettier (`npm run format:check`)**: All files conform to Prettier code formatting rules.

---

## Known External Dependencies & Limitations

1. **Production SMTP/SES Email Provider**: Password reset emails in development and test mode are captured safely in an in-memory outbox (`EmailService.getMockOutbox()`) and displayed in non-production logs. For production deployment, an external email provider (e.g. AWS SES, SendGrid, or custom SMTP) must be configured.
2. **S3 Storage Provider**: Private document storage abstraction is ready and tested with AES-256 encryption. In local development/test mode, simulated presigned URLs are produced, with optional failure simulation for testing. For production deployment, real AWS S3 credentials must be configured.

---

## Pending Modules Roadmap

- [x] **Module 01**: Complete Authentication & Role-Based Access Control (Completed & Verified).
- [x] **Module 02**: Customer Registry & KYC Processing (Completed & Verified).
- [ ] **Module 03**: Rickshaw Inventory (Auto & E-Rickshaw catalogue, Chassis/Motor tracking, Battery details).
- [ ] **Module 04**: Sales Invoicing & Tax Calculation.
- [ ] **Module 05**: Down Payments, Installments (EMI), and Cash/UPI Receipts.
- [ ] **Module 06**: Encrypted Document Vault & Dealership Audit Logs.
