import { z } from 'zod';

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    avatarUrl: z.union([z.url().max(2048), z.null()]).optional()
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one profile field is required');

export const userIdParamsSchema = z
  .object({
    id: z.uuid()
  })
  .strict();

export const notificationPreferencesSchema = z
  .object({
    emailOnAssignment: z.boolean(),
    emailOnDeadline: z.boolean(),
    emailOnMeetingSummary: z.boolean(),
    emailOnInvitation: z.boolean()
  })
  .strict();
