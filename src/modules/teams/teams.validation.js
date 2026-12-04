import { z } from 'zod';

export const teamIdParamsSchema = z.object({ teamId: z.uuid() }).strict();
export const memberParamsSchema = z.object({ teamId: z.uuid(), userId: z.uuid() }).strict();
export const invitationParamsSchema = z.object({ invitationId: z.uuid() }).strict();
export const teamInvitationParamsSchema = z
  .object({ teamId: z.uuid(), invitationId: z.uuid() })
  .strict();

export const createTeamSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    description: z.string().trim().max(5000).nullable().optional()
  })
  .strict();

export const updateTeamSchema = createTeamSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'At least one team field is required');

export const createInvitationSchema = z
  .object({
    email: z.email().max(320),
    role: z.enum(['ADMIN', 'MANAGER', 'MEMBER']).optional()
  })
  .strict();

export const invitationActionSchema = z
  .object({
    token: z.string().min(32).max(256),
    action: z.enum(['accept', 'reject'])
  })
  .strict();

export const updateMemberRoleSchema = z
  .object({
    role: z.enum(['ADMIN', 'MANAGER', 'MEMBER'])
  })
  .strict();
