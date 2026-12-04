import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

describe('credentialed CORS', () => {
  it('allows the configured frontend to preflight the refresh endpoint with credentials', async () => {
    const response = await request(app)
      .options('/api/v1/auth/refresh')
      .set('Origin', process.env.CORS_ORIGIN || 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type');

    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-credentials']).toBe('true');
    expect(response.headers['access-control-allow-origin']).toBe(
      process.env.CORS_ORIGIN || 'http://localhost:5173'
    );
  });
});
