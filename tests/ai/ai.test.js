import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import { deleteStoredAudio } from '../../src/services/storage.service.js';
import {
  cleanIntegrationRecords,
  createTestTeam,
  integrationEnabled,
  registerTestUser
} from '../helpers/team-fixtures.js';

const emails = new Set();
const teamIds = new Set();
const audioPaths = new Set();
const trackEmail = (email) => emails.add(email);
const trackTeamId = (id) => teamIds.add(id);

describe.skipIf(!integrationEnabled)('AI integration API (mock adapters)', () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterEach(async () => {
    try {
      for (const storagePath of audioPaths) {
        await deleteStoredAudio(storagePath);
      }
    } finally {
      audioPaths.clear();
      await cleanIntegrationRecords(teamIds, emails);
    }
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
    const wav = Buffer.alloc(46);
    wav.write('RIFF', 0);
    wav.writeUInt32LE(38, 4);
    wav.write('WAVE', 8);
    wav.write('fmt ', 12);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24);
    wav.writeUInt32LE(8000, 28);
    wav.writeUInt16LE(1, 32);
    wav.writeUInt16LE(8, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(2, 40);

    const audio = await request(app)
      .post(`/api/v1/meetings/${meetingId}/audio`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .attach('audio', wav, { filename: 'integration.wav', contentType: 'audio/wav' });
    if (audio.status === 200) {
      audioPaths.add(audio.body.data.meeting.storagePath);
    }
    const transcriptResponse = await request(app)
      .post(`/api/v1/meetings/${meetingId}/ai/transcribe`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
    const duplicateTranscription = await request(app)
      .post(`/api/v1/meetings/${meetingId}/ai/transcribe`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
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
    expect(audio.status).toBe(200);
    expect(transcriptResponse.status).toBe(200);
    expect(duplicateTranscription.body.data.transcript.id)
      .toBe(transcriptResponse.body.data.transcript.id);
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
