import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import {
  cleanIntegrationRecords,
  createTestTeam,
  integrationEnabled,
  inviteTestUser,
  registerTestUser
} from '../helpers/team-fixtures.js';

const emails = new Set();
const teamIds = new Set();
const trackEmail = (email) => emails.add(email);
const trackTeamId = (id) => teamIds.add(id);

async function createProject(user, teamId) {
  const response = await request(app)
    .post(`/api/v1/teams/${teamId}/projects`)
    .set('Authorization', `Bearer ${user.accessToken}`)
    .send({ name: `Meeting project ${Date.now()}` });
  if (response.status !== 201) {
    throw new Error(`Test project creation failed (${response.status})`);
  }
  return response.body.data.project;
}

async function createMeeting(user, projectId) {
  return request(app)
    .post(`/api/v1/projects/${projectId}/meetings`)
    .set('Authorization', `Bearer ${user.accessToken}`)
    .send({
      title: 'Sprint planning',
      scheduledAt: new Date(Date.now() + 60_000).toISOString(),
      duration: 45
    });
}

describe.skipIf(!integrationEnabled)('meetings API integration', () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterEach(async () => {
    await cleanIntegrationRecords(teamIds, emails);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates and lists a project meeting and hides it cross-team', async () => {
    const admin = await registerTestUser(trackEmail);
    const outsider = await registerTestUser(trackEmail);
    const team = await createTestTeam(admin, trackTeamId);
    const project = await createProject(admin, team.id);

    const created = await createMeeting(admin, project.id);
    const listed = await request(app)
      .get(`/api/v1/projects/${project.id}/meetings`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
    const hidden = await request(app)
      .get(`/api/v1/projects/${project.id}/meetings`)
      .set('Authorization', `Bearer ${outsider.accessToken}`);

    expect(created.status).toBe(201);
    expect(listed.body.data.meetings).toHaveLength(1);
    expect(hidden.status).toBe(404);
  });

  it('requires meeting-project team membership for participants and stores transcript versions', async () => {
    const admin = await registerTestUser(trackEmail);
    const member = await registerTestUser(trackEmail);
    const outsider = await registerTestUser(trackEmail);
    const team = await createTestTeam(admin, trackTeamId);
    await inviteTestUser(admin, team.id, member);
    const project = await createProject(admin, team.id);
    const meeting = await createMeeting(admin, project.id);
    const meetingId = meeting.body.data.meeting.id;

    const addParticipant = await request(app)
      .post(`/api/v1/meetings/${meetingId}/participants`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ userIds: [member.id] });
    const rejectOutsider = await request(app)
      .post(`/api/v1/meetings/${meetingId}/participants`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ userIds: [outsider.id] });
    const first = await request(app)
      .post(`/api/v1/meetings/${meetingId}/transcripts`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ content: 'First transcript' });
    const second = await request(app)
      .post(`/api/v1/meetings/${meetingId}/transcripts`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ content: 'Second transcript' });
    const memberTranscript = await request(app)
      .post(`/api/v1/meetings/${meetingId}/transcripts`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ content: 'Unauthorized transcript' });
    const transcripts = await request(app)
      .get(`/api/v1/meetings/${meetingId}/transcripts`)
      .set('Authorization', `Bearer ${admin.accessToken}`);

    expect(addParticipant.status).toBe(201);
    expect(rejectOutsider.status).toBe(400);
    expect(memberTranscript.status).toBe(403);
    expect(first.body.data.transcript.version).toBe(1);
    expect(second.body.data.transcript.version).toBe(2);
    expect(transcripts.body.data.transcripts[0]).toMatchObject({
      version: 2,
      isLatest: true
    });
  });

  it('rejects invalid audio before contacting Supabase Storage', async () => {
    const admin = await registerTestUser(trackEmail);
    const team = await createTestTeam(admin, trackTeamId);
    const project = await createProject(admin, team.id);
    const meeting = await createMeeting(admin, project.id);

    const invalidAudio = await request(app)
      .post(`/api/v1/meetings/${meeting.body.data.meeting.id}/audio`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .attach('audio', Buffer.from('not a wave file'), {
        filename: 'recording.wav',
        contentType: 'audio/wav'
      });

    expect(invalidAudio.status).toBe(422);
    expect(invalidAudio.body.message).toMatch(/content does not match/i);
  });
});
