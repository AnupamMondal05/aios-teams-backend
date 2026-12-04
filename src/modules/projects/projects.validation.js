import { z } from 'zod';

export const projectParamsSchema = z.object({ projectId: z.uuid() }).strict();
export const teamProjectParamsSchema = z.object({ teamId: z.uuid() }).strict();

const projectFieldsSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(5000).nullable().optional(),
  status: z.enum(['ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED']).optional(),
  startDate: z.iso.datetime({ offset: true }).transform((value) => new Date(value)).nullable().optional(),
  dueDate: z.iso.datetime({ offset: true }).transform((value) => new Date(value)).nullable().optional()
});

const datesAreValid = (value) =>
  !value.startDate || !value.dueDate || value.startDate <= value.dueDate;

export const createProjectSchema = projectFieldsSchema
  .strict()
  .refine(datesAreValid, {
    message: 'startDate must be earlier than or equal to dueDate',
    path: ['dueDate']
  });

export const updateProjectSchema = projectFieldsSchema
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one project field is required')
  .refine(datesAreValid, {
    message: 'startDate must be earlier than or equal to dueDate',
    path: ['dueDate']
  });
