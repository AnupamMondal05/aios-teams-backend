import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const retryableStatuses = new Set([408, 425, 429, 500, 502, 503, 504]);

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function postAiJson({ baseUrl, apiKey, route, payload, idempotencyKey }) {
  let lastError;

  for (let attempt = 0; attempt <= env.AI_REQUEST_RETRIES; attempt += 1) {
    let response;
    try {
      response = await fetch(new URL(route, `${baseUrl.replace(/\/+$/, '')}/`), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(env.AI_REQUEST_TIMEOUT_MS)
      });
    } catch (error) {
      lastError = error;
      if (attempt < env.AI_REQUEST_RETRIES) {
        await pause(Math.min(250 * 2 ** attempt, 4000));
        continue;
      }
      throw new ApiError(502, 'AI service request failed');
    }

    if (response.ok) {
      try {
        return await response.json();
      } catch {
        throw new ApiError(502, 'AI service returned invalid JSON');
      }
    }

    if (retryableStatuses.has(response.status) && attempt < env.AI_REQUEST_RETRIES) {
      lastError = response.status;
      await pause(Math.min(250 * 2 ** attempt, 4000));
      continue;
    }

    throw new ApiError(502, `AI service request failed with status ${response.status}`);
  }

  throw new ApiError(502, lastError ? 'AI service request failed' : 'AI service unavailable');
}
