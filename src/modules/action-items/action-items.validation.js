import { z } from 'zod';

export const actionItemParamsSchema = z.object({ actionItemId: z.uuid() }).strict();
export const actionItemListQuerySchema = z
  .object({
    teamId: z.uuid().optional(),
    projectId: z.uuid().optional(),
    meetingId: z.uuid().optional(),
    status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CONVERTED']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20)
  })
  .strict();

export const updateActionItemSchema = z
  .object({
    title: z.string().trim().min(1).max(240).optional(),
    description: z.string().trim().max(10000).nullable().optional(),
    assigneeId: z.uuid().nullable().optional(),
    deadline: z.iso.datetime({ offset: true }).nullable().optional().transform((value) =>
      value === undefined || value === null ? value : new Date(value)
    ),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
    category: z.string().trim().max(100).nullable().optional()
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one action item field is required');
