import { z } from 'zod';

export const notificationParamsSchema = z
  .object({ notificationId: z.uuid() })
  .strict();

export const notificationQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    unreadOnly: z.stringbool().default(false)
  })
  .strict();
