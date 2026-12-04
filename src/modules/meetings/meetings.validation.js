import { z } from 'zod';

export const projectMeetingParamsSchema = z.object({ projectId: z.uuid() }).strict();
export const meetingListQuerySchema = z
  .object({
    teamId: z.uuid().optional(),
    projectId: z.uuid().optional(),
    status: z.enum(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
    from: z.iso.datetime({ offset: true }).transform((value) => new Date(value)).optional(),
    to: z.iso.datetime({ offset: true }).transform((value) => new Date(value)).optional(),
    upcoming: z.stringbool().optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20)
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'from must be earlier than or equal to to',
    path: ['to']
  });
export const meetingParamsSchema = z.object({ meetingId: z.uuid() }).strict();
export const meetingParticipantParamsSchema = z
  .object({ meetingId: z.uuid(), userId: z.uuid() })
  .strict();

export const createMeetingSchema = z
  .object({
    title: z.string().trim().min(1).max(240),
    description: z.string().trim().max(10000).nullable().optional(),
    scheduledAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
    duration: z.number().int().positive().max(1440).nullable().optional()
  })
  .strict();

export const updateMeetingSchema = z
  .object({
    title: z.string().trim().min(1).max(240).optional(),
    description: z.string().trim().max(10000).nullable().optional(),
    scheduledAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)).optional(),
    duration: z.number().int().positive().max(1440).nullable().optional(),
    status: z.enum(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional()
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one meeting field is required');

export const participantsSchema = z
  .object({
    userIds: z.array(z.uuid()).min(1).max(100)
  })
  .strict()
  .refine((value) => new Set(value.userIds).size === value.userIds.length, {
    message: 'Participant IDs must be unique',
    path: ['userIds']
  });

export const transcriptSchema = z
  .object({
    content: z.string().trim().min(1).max(2_000_000),
    language: z.string().trim().min(2).max(32).optional()
  })
  .strict();
