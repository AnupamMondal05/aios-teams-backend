import { z } from 'zod';
import { ApiError } from '../../../utils/ApiError.js';

export const actionItemResponseSchema = z
  .object({
    actionItems: z
      .array(
        z
          .object({
            suggestedTitle: z.string().trim().min(1).max(240),
            description: z.string().trim().max(10000).nullable().optional(),
            assigneeId: z.uuid().nullable().optional(),
            deadline: z.iso.datetime({ offset: true }).nullable().optional().transform((value) =>
              value === undefined || value === null ? value : new Date(value)
            ),
            priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
            category: z.string().trim().max(100).nullable().optional(),
            confidence: z.number().min(0).max(1).nullable().optional()
          })
          .strict()
      )
      .max(100)
  })
  .strict();

export function parseActionItemsResponse(response) {
  const result = actionItemResponseSchema.safeParse(response);
  if (!result.success) {
    throw new ApiError(502, 'Workflow AI returned an invalid action-items response');
  }
  return result.data;
}
