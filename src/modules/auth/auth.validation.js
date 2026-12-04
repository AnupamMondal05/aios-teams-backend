import { z } from 'zod';
import { Buffer } from 'node:buffer';

const passwordSchema = z
  .string()
  .min(12)
  .max(128)
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 UTF-8 bytes');
const loginPasswordSchema = z
  .string()
  .min(1)
  .max(128)
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 UTF-8 bytes');

export const registerSchema = z
  .object({
    email: z.email().max(320),
    password: passwordSchema,
    name: z.string().trim().min(1).max(120)
  })
  .strict();

export const loginSchema = z
  .object({
    email: z.email().max(320),
    password: loginPasswordSchema
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: passwordSchema
  })
  .strict();

export const forgotPasswordSchema = z
  .object({ email: z.email().max(320) })
  .strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().min(32).max(256),
    newPassword: passwordSchema
  })
  .strict();
