import { describe, it, expect } from 'vitest';
import { hasPermission } from '@autodesk/shared-types';
import {
  customerCreateSchema,
  customerUpdateSchema,
  kycStatusUpdateSchema,
  customerDocumentStatusUpdateSchema,
} from '@autodesk/validation';

describe('Module 02: Frontend Customer & KYC Validation and Permission Tests', () => {
  it('enforces RBAC permissions for Customer and Document operations', () => {
    // ADMIN has full customer, archive, KYC review, and document delete permissions
    expect(hasPermission('ADMIN', 'customers:read')).toBe(true);
    expect(hasPermission('ADMIN', 'customers:write')).toBe(true);
    expect(hasPermission('ADMIN', 'customers:archive')).toBe(true);
    expect(hasPermission('ADMIN', 'customers:kyc:review')).toBe(true);
    expect(hasPermission('ADMIN', 'documents:read')).toBe(true);
    expect(hasPermission('ADMIN', 'documents:upload')).toBe(true);
    expect(hasPermission('ADMIN', 'documents:review')).toBe(true);
    expect(hasPermission('ADMIN', 'documents:delete')).toBe(true);

    // MANAGER can read, write, review KYC and review docs, but CANNOT archive or delete docs
    expect(hasPermission('MANAGER', 'customers:read')).toBe(true);
    expect(hasPermission('MANAGER', 'customers:write')).toBe(true);
    expect(hasPermission('MANAGER', 'customers:archive')).toBe(false);
    expect(hasPermission('MANAGER', 'customers:kyc:review')).toBe(true);
    expect(hasPermission('MANAGER', 'documents:read')).toBe(true);
    expect(hasPermission('MANAGER', 'documents:upload')).toBe(true);
    expect(hasPermission('MANAGER', 'documents:review')).toBe(true);
    expect(hasPermission('MANAGER', 'documents:delete')).toBe(false);

    // STAFF can read, register/update customers, and upload docs, but CANNOT archive, review KYC, review docs, or delete docs
    expect(hasPermission('STAFF', 'customers:read')).toBe(true);
    expect(hasPermission('STAFF', 'customers:write')).toBe(true);
    expect(hasPermission('STAFF', 'customers:archive')).toBe(false);
    expect(hasPermission('STAFF', 'customers:kyc:review')).toBe(false);
    expect(hasPermission('STAFF', 'documents:read')).toBe(true);
    expect(hasPermission('STAFF', 'documents:upload')).toBe(true);
    expect(hasPermission('STAFF', 'documents:review')).toBe(false);
    expect(hasPermission('STAFF', 'documents:delete')).toBe(false);
  });

  it('validates customerCreateSchema enforces Indian phone and pincode formatting', () => {
    const valid = customerCreateSchema.safeParse({
      fullName: 'Santosh Kumar',
      customerType: 'INDIVIDUAL',
      primaryPhone: '9876543210',
      address: {
        city: 'Sultanpur',
        district: 'Sultanpur',
        state: 'Uttar Pradesh',
        pincode: '228001',
      },
    });
    expect(valid.success).toBe(true);

    const invalidPhone = customerCreateSchema.safeParse({
      fullName: 'Santosh Kumar',
      customerType: 'INDIVIDUAL',
      primaryPhone: '1234567890', // Invalid prefix
      address: {
        pincode: '228001',
      },
    });
    expect(invalidPhone.success).toBe(false);

    const invalidPin = customerCreateSchema.safeParse({
      fullName: 'Santosh Kumar',
      customerType: 'INDIVIDUAL',
      primaryPhone: '9876543210',
      address: {
        pincode: '2280', // Too short
      },
    });
    expect(invalidPin.success).toBe(false);
  });

  it('requires businessName when customerType is BUSINESS', () => {
    const missingBusinessName = customerCreateSchema.safeParse({
      fullName: 'Rajesh Sharma',
      customerType: 'BUSINESS',
      businessName: '',
      primaryPhone: '9876543210',
      address: {
        pincode: '228001',
      },
    });
    expect(missingBusinessName.success).toBe(false);

    const validBusiness = customerCreateSchema.safeParse({
      fullName: 'Rajesh Sharma',
      customerType: 'BUSINESS',
      businessName: 'Sharma Auto Fleet',
      primaryPhone: '9876543210',
      address: {
        pincode: '228001',
      },
    });
    expect(validBusiness.success).toBe(true);
  });

  it('enforces that alternatePhone must not match primaryPhone', () => {
    const identicalPhones = customerCreateSchema.safeParse({
      fullName: 'Kailash Nath',
      customerType: 'INDIVIDUAL',
      primaryPhone: '9876543210',
      alternatePhone: '9876543210',
      address: {
        pincode: '228001',
      },
    });
    expect(identicalPhones.success).toBe(false);
  });

  it('requires remarks when rejecting KYC status', () => {
    const rejectedWithoutRemarks = kycStatusUpdateSchema.safeParse({
      kycStatus: 'REJECTED',
      remarks: '',
    });
    expect(rejectedWithoutRemarks.success).toBe(false);

    const rejectedWithRemarks = kycStatusUpdateSchema.safeParse({
      kycStatus: 'REJECTED',
      remarks: 'Incomplete Aadhaar details',
    });
    expect(rejectedWithRemarks.success).toBe(true);

    const verifiedWithoutRemarks = kycStatusUpdateSchema.safeParse({
      kycStatus: 'VERIFIED',
    });
    expect(verifiedWithoutRemarks.success).toBe(true);
  });

  it('requires rejectionReason when rejecting a customer document', () => {
    const docRejectedWithoutReason = customerDocumentStatusUpdateSchema.safeParse({
      documentStatus: 'REJECTED',
      rejectionReason: '',
    });
    expect(docRejectedWithoutReason.success).toBe(false);

    const docRejectedWithReason = customerDocumentStatusUpdateSchema.safeParse({
      documentStatus: 'REJECTED',
      rejectionReason: 'Document image is blurred and unreadable',
    });
    expect(docRejectedWithReason.success).toBe(true);

    const docApproved = customerDocumentStatusUpdateSchema.safeParse({
      documentStatus: 'APPROVED',
    });
    expect(docApproved.success).toBe(true);
  });

  it('validates customerUpdateSchema allows partial updates and validates phone if provided', () => {
    const validPartial = customerUpdateSchema.safeParse({
      occupation: 'Fleet Manager',
    });
    expect(validPartial.success).toBe(true);

    const invalidPhoneUpdate = customerUpdateSchema.safeParse({
      primaryPhone: '0000000000',
    });
    expect(invalidPhoneUpdate.success).toBe(false);
  });
});
