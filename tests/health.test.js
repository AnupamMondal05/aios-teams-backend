import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

vi.mock('../src/config/database.js', () => ({
  prisma: {
    $queryRaw: vi.fn()
  }
}));

const { app } = await import('../src/app.js');
const { prisma } = await import('../src/config/database.js');

describe('GET /', () => {
  it('explains where to find the API and database health check', async () => {
    const response = await request(app).get('/');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      message: 'AI Operating System for Teams API is running',
      data: {
        version: 'v1',
        apiBaseUrl: '/api/v1',
        healthCheckUrl: '/api/v1/health'
      }
    });
  });
});

describe('GET /api/v1/health', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reports healthy when the database query succeeds', async () => {
    prisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);

    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      message: 'Service is healthy',
      data: { database: 'connected' }
    });
    expect(prisma.$queryRaw).toHaveBeenCalledOnce();
  });

  it('returns a sanitized error when the database query fails', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('database connection detail'));

    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      success: false,
      message: 'Internal server error',
      errors: []
    });
  });
});
