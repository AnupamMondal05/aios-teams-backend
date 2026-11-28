import { z } from 'zod';

export const projectParamsSchema = z.object({ projectId: z.uuid() }).strict();
export const teamProjectParamsSchema = z.object({ teamId: z.uuid() }).strict();

export const createProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    description: z.string().trim().max(5000).nullable().optional()
  })
  .strict();

export const updateProjectSchema = createProjectSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'At least one project field is required');
