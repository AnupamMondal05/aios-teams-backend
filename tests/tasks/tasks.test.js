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
const bearer = (user) => `Bearer ${user.accessToken}`;

async function createProject(admin, teamId) {
  const response = await request(app)
    .post(`/api/v1/teams/${teamId}/projects`)
    .set('Authorization', bearer(admin))
    .send({ name: `Project ${Date.now()}-${Math.random()}` });
  if (response.status !== 201) {
    throw new Error(`Test project creation failed with status ${response.status}`);
  }
  return response.body.data.project;
}

async function createTask(user, projectId, data) {
  return request(app)
    .post(`/api/v1/projects/${projectId}/tasks`)
    .set('Authorization', bearer(user))
    .send(data);
}

describe.skipIf(!integrationEnabled)('tasks API integration', () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterEach(async () => {
    await cleanIntegrationRecords(teamIds, emails);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates, filters, and assigns tasks only to project-team members', async () => {
    const admin = await registerTestUser(trackEmail);
    const member = await registerTestUser(trackEmail);
    const outsider = await registerTestUser(trackEmail);
    const team = await createTestTeam(admin, trackTeamId);
    await inviteTestUser(admin, team.id, member);
    const project = await createProject(admin, team.id);

    const invalidAssignment = await createTask(admin, project.id, {
      title: 'Invalid assignee',
      assigneeId: outsider.id
    });
    const created = await createTask(admin, project.id, {
      title: 'Assigned task',
      assigneeId: member.id
    });
    const filtered = await request(app)
      .get(`/api/v1/tasks?projectId=${project.id}&assigneeId=${member.id}&pending=true`)
      .set('Authorization', bearer(member));

    expect(invalidAssignment.status).toBe(400);
    expect(created.status).toBe(201);
    expect(created.body.data.task.position).toBe(0);
    expect(filtered.body.data.tasks.map((task) => task.id)).toContain(created.body.data.task.id);
    expect(
      await prisma.notification.count({
        where: {
          userId: member.id,
          type: 'TASK_ASSIGNED',
          data: { path: ['taskId'], equals: created.body.data.task.id }
        }
      })
    ).toBe(1);
  });

  it('lets members edit assigned tasks but not tasks belonging to other members', async () => {
    const admin = await registerTestUser(trackEmail);
    const member = await registerTestUser(trackEmail);
    const outsider = await registerTestUser(trackEmail);
    const team = await createTestTeam(admin, trackTeamId);
    await inviteTestUser(admin, team.id, member);
    const project = await createProject(admin, team.id);
    const assigned = await createTask(admin, project.id, {
      title: 'Assigned',
      assigneeId: member.id
    });
    const notAssigned = await createTask(admin, project.id, { title: 'Not assigned' });

    const permitted = await request(app)
      .patch(`/api/v1/tasks/${assigned.body.data.task.id}`)
      .set('Authorization', bearer(member))
      .send({ title: 'Updated by assignee' });
    const forbidden = await request(app)
      .patch(`/api/v1/tasks/${notAssigned.body.data.task.id}`)
      .set('Authorization', bearer(member))
      .send({ title: 'Not allowed' });
    const hidden = await request(app)
      .get(`/api/v1/tasks/${assigned.body.data.task.id}`)
      .set('Authorization', bearer(outsider));

    expect(permitted.status).toBe(200);
    expect(forbidden.status).toBe(403);
    expect(hidden.status).toBe(404);
  });

  it('moves and reorders Kanban tasks with persisted positions', async () => {
    const admin = await registerTestUser(trackEmail);
    const team = await createTestTeam(admin, trackTeamId);
    const project = await createProject(admin, team.id);
    const first = await createTask(admin, project.id, { title: 'First' });
    const second = await createTask(admin, project.id, { title: 'Second' });
    const third = await createTask(admin, project.id, { title: 'Third' });

    const moved = await request(app)
      .patch(`/api/v1/tasks/${first.body.data.task.id}/status`)
      .set('Authorization', bearer(admin))
      .send({ status: 'IN_PROGRESS' });
    const reordered = await request(app)
      .patch(`/api/v1/tasks/${third.body.data.task.id}/position`)
      .set('Authorization', bearer(admin))
      .send({ position: 0 });
    const todoColumn = await request(app)
      .get(`/api/v1/projects/${project.id}/tasks?status=TODO&sortBy=position&sortOrder=asc`)
      .set('Authorization', bearer(admin));
    const progressColumn = await request(app)
      .get(`/api/v1/projects/${project.id}/tasks?status=IN_PROGRESS&sortBy=position&sortOrder=asc`)
      .set('Authorization', bearer(admin));

    expect(moved.body.data.task).toMatchObject({ status: 'IN_PROGRESS', position: 0 });
    expect(reordered.body.data.task.position).toBe(0);
    expect(todoColumn.body.data.tasks.map((task) => task.id)).toEqual([
      third.body.data.task.id,
      second.body.data.task.id
    ]);
    expect(progressColumn.body.data.tasks[0].id).toBe(first.body.data.task.id);
  });

  it('filters overdue and upcoming tasks while hiding project tasks cross-team', async () => {
    const admin = await registerTestUser(trackEmail);
    const outsider = await registerTestUser(trackEmail);
    const team = await createTestTeam(admin, trackTeamId);
    const project = await createProject(admin, team.id);
    await createTask(admin, project.id, {
      title: 'Overdue',
      dueDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    });
    await createTask(admin, project.id, {
      title: 'Upcoming',
      dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    });

    const overdue = await request(app)
      .get(`/api/v1/tasks?projectId=${project.id}&overdue=true`)
      .set('Authorization', bearer(admin));
    const upcoming = await request(app)
      .get(`/api/v1/tasks?projectId=${project.id}&upcoming=true&upcomingDays=3`)
      .set('Authorization', bearer(admin));
    const hidden = await request(app)
      .get(`/api/v1/projects/${project.id}/tasks`)
      .set('Authorization', bearer(outsider));

    expect(overdue.body.data.tasks.map((task) => task.title)).toEqual(['Overdue']);
    expect(upcoming.body.data.tasks.map((task) => task.title)).toEqual(['Upcoming']);
    expect(hidden.status).toBe(404);
  });
});
