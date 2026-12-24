import { z } from 'zod';
import { avatarImageSchema } from './commonValidator.js';

// Registration / Signup Validation Schema
export const signupSchema = z
  .object({
    name: z
      .string({ required_error: 'Full name is required' })
      .trim()
      .min(2, { message: 'Name must be at least 2 characters long' })
      .max(60, { message: 'Name cannot exceed 60 characters' }),
    email: z
      .string({ required_error: 'Email address is required' })
      .trim()
      .min(1, { message: 'Email address is required' })
      .email({ message: 'Please enter a valid email address' }),
    password: z
      .string({ required_error: 'Password is required' })
      .min(6, { message: 'Password must be at least 6 characters long' })
      .max(128, { message: 'Password cannot exceed 128 characters' }),
    phone: z
      .string({ required_error: 'Contact phone number is required' })
      .trim()
      .min(1, { message: 'Contact phone number is required' })
      .refine(
        (val) => {
          const digits = val.replace(/\D/g, '');
          return digits.length === 10 || (digits.length === 12 && digits.startsWith('91'));
        },
        {
          message: 'Please enter a valid 10-digit mobile number',
        }
      )
      .transform((val) => {
        const digits = val.replace(/\D/g, '').slice(-10);
        return `+91 ${digits}`;
      }),
    role: z
      .enum(['user', 'host'], {
        invalid_type_error: 'Role must be user or host',
      })
      .default('user'),
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, { message: 'Verification code must contain 6 numeric digits' })
      .optional(),
  })
  .strict({ message: 'Unrecognized fields submitted in registration payload' });

export const registerSchema = signupSchema;

// Login Validation Schema
export const loginSchema = z
  .object({
    email: z
      .string({ required_error: 'Email address is required' })
      .trim()
      .min(1, { message: 'Email address is required' })
      .email({ message: 'Please enter a valid email address' }),
    password: z
      .string({ required_error: 'Password is required' })
      .min(1, { message: 'Password is required' })
      .max(128, { message: 'Password length is invalid' }),
    requiredRole: z.enum(['user', 'host', 'admin']).optional(),
    role: z.enum(['user', 'host', 'admin']).optional(),
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, { message: 'Verification code must contain 6 numeric digits' })
      .optional(),
  })
  .strict({ message: 'Unrecognized fields submitted in login payload' });

// Forgot Password Schema
export const forgotPasswordSchema = z
  .object({
    email: z
      .string({ required_error: 'Email address is required' })
      .trim()
      .min(1, { message: 'Email address is required' })
      .email({ message: 'Please enter a valid email address' }),
    role: z.enum(['user', 'host']).optional(),
  })
  .strict();

// Update Profile Schema
export const updateProfileSchema = z
  .object({
    name: z
      .string({ required_error: 'Full name is required' })
      .trim()
      .min(2, { message: 'Full name must be at least 2 characters long' })
      .max(60, { message: 'Full name cannot exceed 60 characters' })
      .regex(/^[a-zA-Z\s.'-]+$/, { message: 'Full name must contain letters and spaces only' })
      .refine((val) => val.replace(/[^a-zA-Z]/g, '').length >= 2, {
        message: 'Full name must contain at least 2 alphabetic letters',
      }),
    phone: z
      .string()
      .trim()
      .optional()
      .nullable()
      .refine(
        (val) => {
          if (!val || val.trim() === '') return true;
          const digits = val.replace(/\D/g, '');
          const raw10 = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
          if (raw10.length !== 10) return false;
          if (!/^[6-9]/.test(raw10)) return false;
          if (/^(\d)\1{9}$/.test(raw10)) return false;
          if (raw10 === '1234567890' || raw10 === '0123456789') return false;
          return true;
        },
        { message: 'Please enter a genuine 10-digit mobile number starting with 6, 7, 8, or 9' }
      ),
    bio: z.string().trim().optional().nullable(),
    avatar: avatarImageSchema.optional().nullable(),
    aadharPhoto: z.string().trim().optional().nullable(),
  });

// Change Password Schema
export const changePasswordSchema = z
  .object({
    oldPassword: z
      .string({ required_error: 'Current password is required' })
      .min(1, { message: 'Current password is required' }),
    newPassword: z
      .string({ required_error: 'New password is required' })
      .min(6, { message: 'New password must be at least 6 characters long' })
      .max(128, { message: 'Password cannot exceed 128 characters' }),
  })
  .strict();

// Set Password Schema (for Google-authenticated accounts defining a password for the first time)
export const setPasswordSchema = z
  .object({
    newPassword: z
      .string({ required_error: 'New password is required' })
      .min(6, { message: 'New password must be at least 6 characters long' })
      .max(128, { message: 'Password cannot exceed 128 characters' }),
  })
  .strict();

// OTP Verification Schema (Register and Login)
export const verifyOtpSchema = z
  .object({
    email: z
      .string({ required_error: 'Email address is required' })
      .trim()
      .min(1, { message: 'Email address is required' })
      .email({ message: 'Please enter a valid email address' }),
    otp: z
      .string({ required_error: '6-digit OTP code is required' })
      .trim()
      .length(6, { message: 'Verification code must be exactly 6 digits' })
      .regex(/^\d{6}$/, { message: 'Verification code must contain 6 numeric digits' }),
    requiredRole: z.enum(['user', 'host', 'admin']).optional(),
    role: z.enum(['user', 'host', 'admin']).optional(),
  })
  .strict();

// Resend OTP Schema
export const resendOtpSchema = z
  .object({
    email: z
      .string({ required_error: 'Email address is required' })
      .trim()
      .min(1, { message: 'Email address is required' })
      .email({ message: 'Please enter a valid email address' }),
    purpose: z.enum(['register', 'login'], {
      required_error: 'Purpose is required (register or login)',
    }),
    role: z.enum(['user', 'host', 'admin']).optional(),
  })
  .strict();


