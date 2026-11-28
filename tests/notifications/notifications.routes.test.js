import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';

describe('notification routes', () => {
  it('requires authentication for notification inbox endpoints', async () => {
    const response = await request(app).get('/api/v1/notifications');
    expect(response.status).toBe(401);
  });
});
