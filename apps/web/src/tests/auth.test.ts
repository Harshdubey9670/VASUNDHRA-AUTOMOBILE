import { describe, it, expect } from 'vitest';
import { hasPermission } from '@autodesk/shared-types';
import { loginSchema, createUserSchema, passwordComplexityRegex } from '@autodesk/validation';

describe('Frontend Auth & Permission Validation Tests', () => {
  it('enforces centralized permission rules for ADMIN, MANAGER, and STAFF', () => {
    // ADMIN has full permissions
    expect(hasPermission('ADMIN', 'users:manage')).toBe(true);
    expect(hasPermission('ADMIN', 'audit:read')).toBe(true);
    expect(hasPermission('ADMIN', 'inventory:write')).toBe(true);

    // MANAGER has operational permissions but NO user management
    expect(hasPermission('MANAGER', 'users:manage')).toBe(false);
    expect(hasPermission('MANAGER', 'inventory:write')).toBe(true);
    expect(hasPermission('MANAGER', 'sales:write')).toBe(true);

    // STAFF has limited operational permissions
    expect(hasPermission('STAFF', 'users:manage')).toBe(false);
    expect(hasPermission('STAFF', 'inventory:write')).toBe(false);
    expect(hasPermission('STAFF', 'sales:read')).toBe(true);
  });

  it('validates password complexity regex', () => {
    // Valid password: mixed case, number, symbol, min 8 chars
    expect(passwordComplexityRegex.test('AutoDesk@2026!')).toBe(true);
    expect(passwordComplexityRegex.test('StrongPass#1')).toBe(true);

    // Invalid passwords
    expect(passwordComplexityRegex.test('lowercaseonly1!')).toBe(false); // No uppercase
    expect(passwordComplexityRegex.test('UPPERCASEONLY1!')).toBe(false); // No lowercase
    expect(passwordComplexityRegex.test('NoDigitsHere!@#')).toBe(false); // No digit
    expect(passwordComplexityRegex.test('NoSymbols12345')).toBe(false); // No symbol
    expect(passwordComplexityRegex.test('Short1!')).toBe(false); // Too short (<8)
  });

  it('validates login schema rejects invalid emails', () => {
    const invalidEmail = loginSchema.safeParse({
      email: 'not-an-email',
      password: 'password123',
    });
    expect(invalidEmail.success).toBe(false);

    const validLogin = loginSchema.safeParse({
      email: 'Staff@Autodesk-Sultanpur.In',
      password: 'ValidPassword123!',
    });
    expect(validLogin.success).toBe(true);
    if (validLogin.success) {
      expect(validLogin.data.email).toBe('staff@autodesk-sultanpur.in'); // lowercase normalization
    }
  });

  it('validates createUserSchema strictly rejects ADMIN role', () => {
    const adminAttempt = createUserSchema.safeParse({
      name: 'Attempted Admin',
      email: 'admin@autodesk.in',
      phone: '9876543210',
      password: 'Password123!@#',
      role: 'ADMIN',
      branch: 'Sultanpur Central',
    });
    expect(adminAttempt.success).toBe(false);

    const validStaff = createUserSchema.safeParse({
      name: 'Valid Staff',
      email: 'staff@autodesk.in',
      phone: '9876543210',
      password: 'Password123!@#',
      role: 'STAFF',
      branch: 'Sultanpur Central',
    });
    expect(validStaff.success).toBe(true);
  });
});
