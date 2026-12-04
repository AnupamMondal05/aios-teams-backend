import { z } from 'zod';

const dateTime = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const dashboardQuerySchema = z
  .object({
    teamId: z.uuid().optional(),
    projectId: z.uuid().optional(),
    from: dateTime.optional(),
    to: dateTime.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    weeks: z.coerce.number().int().min(1).max(52).default(8)
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'from must be earlier than or equal to to',
    path: ['to']
  });
