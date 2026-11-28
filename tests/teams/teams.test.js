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

describe.skipIf(!integrationEnabled)('teams API integration', () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterEach(async () => {
    await cleanIntegrationRecords(teamIds, emails);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates a team with its creator as ADMIN', async () => {
    const admin = await registerTestUser(trackEmail);
    const team = await createTestTeam(admin, trackTeamId);
    const members = await request(app)
      .get(`/api/v1/teams/${team.id}/members`)
      .set('Authorization', `Bearer ${admin.accessToken}`);

    expect(team.role).toBe('ADMIN');
    expect(members.status).toBe(200);
    expect(members.body.data.members).toHaveLength(1);
    expect(members.body.data.members[0]).toMatchObject({ id: admin.id, role: 'ADMIN' });
  });

  it('accepts a hashed invitation and prevents duplicate membership', async () => {
    const admin = await registerTestUser(trackEmail);
    const invitee = await registerTestUser(trackEmail);
    const team = await createTestTeam(admin, trackTeamId);

    await inviteTestUser(admin, team.id, invitee);
    const members = await request(app)
      .get(`/api/v1/teams/${team.id}/members`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
    const duplicateInvite = await request(app)
      .post(`/api/v1/teams/${team.id}/invitations`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ email: invitee.email });

    expect(members.body.data.members).toHaveLength(2);
    expect(duplicateInvite.status).toBe(409);
    expect(
      await prisma.notification.count({
        where: { userId: invitee.id, type: 'TEAM_INVITATION' }
      })
    ).toBe(1);
  });

  it('enforces admin-only team changes and protects the last admin', async () => {
    const admin = await registerTestUser(trackEmail);
    const member = await registerTestUser(trackEmail);
    const team = await createTestTeam(admin, trackTeamId);
    await inviteTestUser(admin, team.id, member);

    const demoteLastAdmin = await request(app)
      .patch(`/api/v1/teams/${team.id}/members/${admin.id}/role`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ role: 'MEMBER' });
    const memberUpdate = await request(app)
      .patch(`/api/v1/teams/${team.id}`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ name: 'Unauthorized change' });

    expect(demoteLastAdmin.status).toBe(409);
    expect(memberUpdate.status).toBe(403);
  });

  it('hides team and project resources from users outside the team', async () => {
    const admin = await registerTestUser(trackEmail);
    const outsider = await registerTestUser(trackEmail);
    const team = await createTestTeam(admin, trackTeamId);
    const projectResponse = await request(app)
      .post(`/api/v1/teams/${team.id}/projects`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ name: 'Private project' });
    const projectId = projectResponse.body.data.project.id;
    const hiddenTeam = await request(app)
      .get(`/api/v1/teams/${team.id}`)
      .set('Authorization', `Bearer ${outsider.accessToken}`);
    const hiddenProject = await request(app)
      .get(`/api/v1/projects/${projectId}`)
      .set('Authorization', `Bearer ${outsider.accessToken}`);

    expect(projectResponse.status).toBe(201);
    expect(hiddenTeam.status).toBe(404);
    expect(hiddenProject.status).toBe(404);
  });

  it('supports project CRUD and returns aggregated progress', async () => {
    const admin = await registerTestUser(trackEmail);
    const team = await createTestTeam(admin, trackTeamId);
    const created = await request(app)
      .post(`/api/v1/teams/${team.id}/projects`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ name: 'Roadmap', description: 'Initial roadmap' });
    const projectId = created.body.data.project.id;
    const task = await request(app)
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ title: 'Ship feature' });
    const completed = await request(app)
      .patch(`/api/v1/tasks/${task.body.data.task.id}/status`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ status: 'COMPLETED' });
    const progress = await request(app)
      .get(`/api/v1/projects/${projectId}/progress`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
    const updated = await request(app)
      .patch(`/api/v1/projects/${projectId}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ name: 'Roadmap 2' });
    const removed = await request(app)
      .delete(`/api/v1/projects/${projectId}`)
      .set('Authorization', `Bearer ${admin.accessToken}`);

    expect(created.status).toBe(201);
    expect(completed.status).toBe(200);
    expect(progress.body.data.progress).toEqual({
      completed: 1,
      total: 1,
      percentComplete: 100
    });
    expect(updated.body.data.project.name).toBe('Roadmap 2');
    expect(removed.status).toBe(200);
  });
});
