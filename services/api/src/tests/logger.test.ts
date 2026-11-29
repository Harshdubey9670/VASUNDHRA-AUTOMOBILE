import { describe, it, expect } from 'vitest';
import { maskSensitiveString, sanitizeLogData } from '../utils/logger.js';

describe('Logger Sensitive Data Redaction', () => {
  it('masks Indian Aadhaar numbers in text', () => {
    const raw = 'Customer aadhaar number is 5432 1234 9876';
    const masked = maskSensitiveString(raw);
    expect(masked).toBe('Customer aadhaar number is XXXX-XXXX-9876');
    expect(masked).not.toContain('5432 1234');
  });

  it('masks Indian PAN numbers in text', () => {
    const raw = 'Customer PAN is ABCDE1234F for verification';
    const masked = maskSensitiveString(raw);
    expect(masked).toBe('Customer PAN is XXXXX1234X for verification');
    expect(masked).not.toContain('ABCDE');
  });

  it('masks Bearer tokens in text', () => {
    const raw =
      'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0';
    const masked = maskSensitiveString(raw);
    expect(masked).toContain('Bearer [REDACTED_TOKEN]');
    expect(masked).not.toContain('eyJhbGciOi');
  });

  it('sanitizes objects with password and secret fields', () => {
    const payload = {
      email: 'owner@autodesk.in',
      password: 'SuperSecretPassword123!',
      nested: {
        token: 'secret_token_value',
        aadhaarNumber: '123456789012',
        panNumber: 'ABCDE1234F',
        documentContent: 'JVBERi0xLjQKJcOkw7zDtsOfCjIgMCBvYmoKPDw...',
      },
    };

    const sanitized = sanitizeLogData(payload) as Record<string, unknown>;
    const nested = sanitized.nested as Record<string, unknown>;

    expect(sanitized.email).toBe('owner@autodesk.in');
    expect(sanitized.password).toBe('[REDACTED]');
    expect(nested.token).toBe('[REDACTED]');
    expect(nested.aadhaarNumber).toBe('XXXX-XXXX-9012');
    expect(nested.panNumber).toBe('XXXXX1234X');
    expect(nested.documentContent).toBe('[REDACTED]');
  });
});
