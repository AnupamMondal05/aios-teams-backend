import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';

describe('dashboard routes', () => {
  it('requires authentication for dashboard endpoints', async () => {
    const response = await request(app).get('/api/v1/dashboard/overview');
    expect(response.status).toBe(401);
  });
});
