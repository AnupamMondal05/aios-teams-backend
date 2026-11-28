import { z } from 'zod';

export const actionItemParamsSchema = z.object({ actionItemId: z.uuid() }).strict();
