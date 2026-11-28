import { env } from '../config/env.js';
import { postAiJson } from './ai-http.js';
import {
  parseSummaryResponse,
  parseTranscriptionResponse
} from '../modules/ai/meeting-intelligence/meeting-intelligence.validation.js';

function createMockTranscription({ meetingId }) {
  return {
    transcript: `Mock transcription for meeting ${meetingId}. The team reviewed project progress, discussed current blockers, and agreed to follow up on the next steps.`,
    language: 'en'
  };
}

function createMockSummary({ transcript }) {
  const excerpt = transcript.trim().slice(0, 180);
  return {
    summary: `The meeting covered project progress, blockers, and follow-up work. Transcript excerpt: ${excerpt}`,
    keyPoints: [
      'The team reviewed current project progress.',
      'Participants discussed blockers and dependencies.',
      'Follow-up work was identified.'
    ],
    decisions: ['The team will track agreed follow-up work as action items.']
  };
}

export async function transcribeAudio(input, idempotencyKey) {
  if (env.AI_MODE === 'mock') {
    return parseTranscriptionResponse(createMockTranscription(input));
  }

  const response = await postAiJson({
    baseUrl: env.AI_MEETING_API_URL,
    apiKey: env.AI_MEETING_API_KEY,
    route: '/v1/transcriptions',
    payload: input,
    idempotencyKey
  });
  return parseTranscriptionResponse(response);
}

export async function summarizeTranscript(input, idempotencyKey) {
  if (env.AI_MODE === 'mock') {
    return parseSummaryResponse(createMockSummary(input));
  }

  const response = await postAiJson({
    baseUrl: env.AI_MEETING_API_URL,
    apiKey: env.AI_MEETING_API_KEY,
    route: '/v1/summaries',
    payload: input,
    idempotencyKey
  });
  return parseSummaryResponse(response);
}
