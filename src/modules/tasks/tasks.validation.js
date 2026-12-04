import { z } from 'zod';

const taskStatus = z.enum(['TODO', 'IN_PROGRESS', 'COMPLETED']);
const priority = z.enum(['LOW', 'MEDIUM', 'HIGH']);
const sortBy = z.enum(['createdAt', 'updatedAt', 'dueDate', 'priority', 'title', 'position']);

export const projectTaskParamsSchema = z.object({ projectId: z.uuid() }).strict();
export const taskParamsSchema = z.object({ taskId: z.uuid() }).strict();

export const createTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(240),
    description: z.string().trim().max(10000).nullable().optional(),
    assigneeId: z.uuid().nullable().optional(),
    priority: priority.default('MEDIUM'),
    dueDate: z.iso.datetime({ offset: true }).nullable().optional().transform((value) =>
      value === undefined || value === null ? value : new Date(value)
    ),
    category: z.string().trim().max(100).nullable().optional()
  })
  .strict();

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(240).optional(),
    description: z.string().trim().max(10000).nullable().optional(),
    assigneeId: z.uuid().nullable().optional(),
    priority: priority.optional(),
    dueDate: z.iso.datetime({ offset: true }).nullable().optional().transform((value) =>
      value === undefined || value === null ? value : new Date(value)
    ),
    category: z.string().trim().max(100).nullable().optional()
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one task field is required');

export const updateTaskStatusSchema = z.object({ status: taskStatus }).strict();
export const updateTaskPositionSchema = z
  .object({
    status: taskStatus.optional(),
    position: z.coerce.number().int().min(0).max(100000)
  })
  .strict();

const queryBoolean = z
  .union([z.boolean(), z.stringbool()])
  .optional();

export const taskListQuerySchema = z
  .object({
    teamId: z.uuid().optional(),
    projectId: z.uuid().optional(),
    assigneeId: z.uuid().optional(),
    status: taskStatus.optional(),
    priority: priority.optional(),
    search: z.string().trim().min(1).max(120).optional(),
    pending: queryBoolean,
    completed: queryBoolean,
    overdue: queryBoolean,
    dueFrom: z.iso.datetime({ offset: true }).transform((value) => new Date(value)).optional(),
    dueTo: z.iso.datetime({ offset: true }).transform((value) => new Date(value)).optional(),
    upcoming: queryBoolean,
    upcomingDays: z.coerce.number().int().min(1).max(90).default(7),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    sortBy: sortBy.default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc')
  })
  .strict()
  .refine(
    (value) => !(value.pending && value.completed),
    { message: 'pending and completed filters cannot both be true', path: ['completed'] }
  )
  .refine((value) => !value.dueFrom || !value.dueTo || value.dueFrom <= value.dueTo, {
    message: 'dueFrom must be earlier than or equal to dueTo',
    path: ['dueTo']
  });
