import { env } from '../config/env.js';
import { postAiJson } from './ai-http.js';
import { parseActionItemsResponse } from '../modules/ai/workflow-intelligence/workflow-intelligence.validation.js';

function createMockActionItems() {
  return {
    actionItems: [
      {
        suggestedTitle: 'Share the project progress update',
        description: 'Prepare and share a concise update covering progress and blockers.',
        assigneeId: null,
        deadline: null,
        priority: 'MEDIUM',
        category: 'follow-up'
      },
      {
        suggestedTitle: 'Review the agreed next steps',
        description: 'Confirm owners and timing for the follow-up work discussed in the meeting.',
        assigneeId: null,
        deadline: null,
        priority: 'LOW',
        category: 'planning'
      }
    ]
  };
}

export async function extractActionItems(input, idempotencyKey) {
  if (env.AI_MODE === 'mock') {
    return parseActionItemsResponse(createMockActionItems());
  }

  const response = await postAiJson({
    baseUrl: env.AI_WORKFLOW_API_URL,
    apiKey: env.AI_WORKFLOW_API_KEY,
    route: '/v1/action-items',
    payload: input,
    idempotencyKey
  });
  return parseActionItemsResponse(response);
}
