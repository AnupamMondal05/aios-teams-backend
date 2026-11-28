import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import {
  cleanIntegrationRecords,
  createTestTeam,
  integrationEnabled,
  registerTestUser
} from '../helpers/team-fixtures.js';

const emails = new Set();
const teamIds = new Set();
const trackEmail = (email) => emails.add(email);
const trackTeamId = (id) => teamIds.add(id);

describe.skipIf(!integrationEnabled)('AI integration API (mock adapters)', () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterEach(async () => {
    await cleanIntegrationRecords(teamIds, emails);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('summarizes a transcript, extracts actions, approves one, and converts it once', async () => {
    const admin = await registerTestUser(trackEmail);
    const team = await createTestTeam(admin, trackTeamId);
    const projectResponse = await request(app)
      .post(`/api/v1/teams/${team.id}/projects`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ name: `AI project ${Date.now()}` });
    const projectId = projectResponse.body.data.project.id;
    const meetingResponse = await request(app)
      .post(`/api/v1/projects/${projectId}/meetings`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        title: 'AI test meeting',
        scheduledAt: new Date(Date.now() + 60_000).toISOString()
      });
    const meetingId = meetingResponse.body.data.meeting.id;
    const transcriptResponse = await request(app)
      .post(`/api/v1/meetings/${meetingId}/transcripts`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ content: 'The team reviewed progress and agreed to share follow-up notes.' });
    const summary = await request(app)
      .post(`/api/v1/meetings/${meetingId}/ai/summarize`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
    const duplicateSummary = await request(app)
      .post(`/api/v1/meetings/${meetingId}/ai/summarize`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
    const extracted = await request(app)
      .post(`/api/v1/meetings/${meetingId}/ai/extract-actions`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
    const actionItemId = extracted.body.data.actionItems[0].id;
    const approved = await request(app)
      .post(`/api/v1/action-items/${actionItemId}/approve`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
    const converted = await request(app)
      .post(`/api/v1/action-items/${actionItemId}/convert-to-task`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
    const duplicateConversion = await request(app)
      .post(`/api/v1/action-items/${actionItemId}/convert-to-task`)
      .set('Authorization', `Bearer ${admin.accessToken}`);

    expect(projectResponse.status).toBe(201);
    expect(meetingResponse.status).toBe(201);
    expect(transcriptResponse.status).toBe(201);
    expect(summary.status).toBe(200);
    expect(summary.body.data.summary.keyPoints.decisions).toBeInstanceOf(Array);
    expect(duplicateSummary.body.data.summary.id).toBe(summary.body.data.summary.id);
    expect(extracted.status).toBe(200);
    expect(approved.body.data.actionItem.status).toBe('APPROVED');
    expect(converted.status).toBe(201);
    expect(converted.body.data.task.title).toBe(extracted.body.data.actionItems[0].suggestedTitle);
    expect(duplicateConversion.status).toBe(409);
    expect(
      await prisma.notification.count({
        where: { userId: admin.id, type: 'MEETING_SUMMARY_READY' }
      })
    ).toBe(1);
  });
});
