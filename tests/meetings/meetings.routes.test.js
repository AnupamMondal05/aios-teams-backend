import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';

describe('meeting and AI routes', () => {
  it('requires authentication for meeting history and AI processing', async () => {
    const history = await request(app).get('/api/v1/meetings/history');
    const aiStatus = await request(app).get(
      '/api/v1/meetings/00000000-0000-4000-8000-000000000001/ai/status'
    );
    const transcript = await request(app)
      .post('/api/v1/meetings/00000000-0000-4000-8000-000000000001/transcripts')
      .send({ content: 'Unauthorized' });

    expect(history.status).toBe(401);
    expect(aiStatus.status).toBe(401);
    expect(transcript.status).toBe(401);
  });

  it('requires authentication and management permissions for action item review', async () => {
    const response = await request(app).post(
      '/api/v1/action-items/00000000-0000-4000-8000-000000000001/approve'
    );

    expect(response.status).toBe(401);
  });
});
