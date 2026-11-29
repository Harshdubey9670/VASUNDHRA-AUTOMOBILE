import { z } from 'zod';
import { indianPhoneSchema } from './common.js';

export const passwordComplexityRegex =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#^()_+=\-[\]{}|;:,.<>~`])[A-Za-z\d@$!%*?&#^()_+=\-[\]{}|;:,.<>~`]{8,}$/;

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password must not exceed 128 characters')
  .regex(
    passwordComplexityRegex,
    'Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character',
  );

export const loginSchema = z.object({
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Password confirmation is required'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'New password and confirmation do not match',
    path: ['confirmPassword'],
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'New password must be different from current password',
    path: ['newPassword'],
  });

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Invalid email address').toLowerCase(),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(1, 'Reset token is required'),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Password confirmation is required'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'New password and confirmation do not match',
    path: ['confirmPassword'],
  });

export const firstOwnerBootstrapSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters'),
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  phone: indianPhoneSchema,
  password: passwordSchema,
  setupSecret: z.string().min(16, 'Setup secret must be at least 16 characters long'),
  branch: z.string().trim().default('Sultanpur Central'),
});

// Normal user creation (restricted to MANAGER or STAFF; ADMIN is strictly forbidden here)
export const createUserSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters'),
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  phone: indianPhoneSchema,
  password: passwordSchema,
  role: z.enum(['MANAGER', 'STAFF'], {
    errorMap: () => ({ message: "New user role must be 'MANAGER' or 'STAFF'" }),
  }),
  branch: z.string().trim().default('Sultanpur Central'),
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').optional(),
  phone: indianPhoneSchema.optional(),
  branch: z.string().trim().optional(),
});

export const updateUserStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE', 'LOCKED']),
});

export const updateUserRoleSchema = z.object({
  role: z.enum(['MANAGER', 'STAFF'], {
    errorMap: () => ({ message: "Role assignment must be 'MANAGER' or 'STAFF'" }),
  }),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type FirstOwnerBootstrapInput = z.infer<typeof firstOwnerBootstrapSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;
export type UpdateUserRoleInput = z.infer<typeof updateUserRoleSchema>;
