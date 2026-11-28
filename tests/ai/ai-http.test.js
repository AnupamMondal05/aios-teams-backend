import { afterEach, describe, expect, it, vi } from 'vitest';
import { postAiJson } from '../../src/integrations/ai-http.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AI HTTP client', () => {
  it('retries transient provider failures using idempotency headers', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ result: 'ok' })
      });
    vi.stubGlobal('fetch', fetch);

    const result = await postAiJson({
      baseUrl: 'https://ai.example.test',
      apiKey: 'server-only-secret',
      route: '/v1/test',
      payload: { meetingId: 'meeting-id' },
      idempotencyKey: 'meeting:meeting-id:test:1'
    });

    expect(result).toEqual({ result: 'ok' });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0][1].headers).toMatchObject({
      Authorization: 'Bearer server-only-secret',
      'Idempotency-Key': 'meeting:meeting-id:test:1'
    });
  });

  it('maps terminal provider errors without leaking response bodies', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        text: async () => 'private provider diagnostic'
      })
    );

    await expect(
      postAiJson({
        baseUrl: 'https://ai.example.test',
        apiKey: 'server-only-secret',
        route: '/v1/test',
        payload: {},
        idempotencyKey: 'request-id'
      })
    ).rejects.toMatchObject({
      statusCode: 502,
      message: 'AI service request failed with status 400'
    });
  });
});
