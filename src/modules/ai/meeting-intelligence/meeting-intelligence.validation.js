import { z } from 'zod';
import { ApiError } from '../../../utils/ApiError.js';

export const summariesQuerySchema = z
  .object({
    teamId: z.uuid().optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20)
  })
  .strict();

export const transcriptionResponseSchema = z
  .object({
    transcript: z.string().trim().min(1).max(2_000_000),
    language: z.string().trim().min(2).max(32).optional()
  })
  .strict();

export const summaryResponseSchema = z
  .object({
    summary: z.string().trim().min(1).max(100_000),
    keyPoints: z.array(z.string().trim().min(1).max(2000)).max(100),
    decisions: z.array(z.string().trim().min(1).max(2000)).max(100)
  })
  .strict();

export function parseTranscriptionResponse(response) {
  const result = transcriptionResponseSchema.safeParse(response);
  if (!result.success) {
    throw new ApiError(502, 'Meeting AI returned an invalid transcription response');
  }
  return result.data;
}

export function parseSummaryResponse(response) {
  const result = summaryResponseSchema.safeParse(response);
  if (!result.success) {
    throw new ApiError(502, 'Meeting AI returned an invalid summary response');
  }
  return result.data;
}
