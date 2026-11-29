import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/config/database.js';

export const integrationEnabled = Boolean(process.env.TEST_DATABASE_URL);
export const testPassword = 'integration-test-password-42';

export async function registerTestUser(trackEmail) {
  const email = `team-test-${randomUUID()}@example.test`;
  trackEmail(email);
  const response = await request(app).post('/api/v1/auth/register').send({
    email,
    password: testPassword,
    name: 'Integration User'
  });
  if (response.status !== 201) {
    throw new Error(`Test account registration failed with status ${response.status}`);
  }
  return {
    id: response.body.data.user.id,
    email,
    accessToken: response.body.data.accessToken
  };
}

export async function createTestTeam(user, trackTeamId, name = `Team ${randomUUID()}`) {
  const response = await request(app)
    .post('/api/v1/teams')
    .set('Authorization', `Bearer ${user.accessToken}`)
    .send({ name });
  if (response.status !== 201) {
    throw new Error(`Test team creation failed with status ${response.status}`);
  }
  trackTeamId(response.body.data.team.id);
  return response.body.data.team;
}

export async function inviteTestUser(admin, teamId, invitee, role = 'MEMBER') {
  const invitationResponse = await request(app)
    .post(`/api/v1/teams/${teamId}/invitations`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({ email: invitee.email, role });
  if (invitationResponse.status !== 201) {
    throw new Error(`Test invitation failed with status ${invitationResponse.status}`);
  }

  const token = new URL(invitationResponse.body.data.invitation.inviteUrl).searchParams.get('token');
  const acceptResponse = await request(app)
    .post(`/api/v1/teams/${teamId}/invitations/accept`)
    .set('Authorization', `Bearer ${invitee.accessToken}`)
    .send({ token, action: 'accept' });
  if (acceptResponse.status !== 200) {
    throw new Error(`Test invitation acceptance failed with status ${acceptResponse.status}`);
  }
}

export async function cleanIntegrationRecords(teamIds, emails) {
  const emailList = [...emails];
  const users = emailList.length
    ? await prisma.user.findMany({
        where: { email: { in: emailList } },
        select: { id: true }
      })
    : [];
  const userIds = users.map(({ id }) => id);

  if (teamIds.size > 0 || userIds.length > 0) {
    await prisma.team.deleteMany({
      where: {
        OR: [
          ...(teamIds.size > 0 ? [{ id: { in: [...teamIds] } }] : []),
          ...(userIds.length > 0 ? [{ createdById: { in: userIds } }] : [])
        ]
      }
    });
    teamIds.clear();
  }
  if (emailList.length > 0) {
    await prisma.user.deleteMany({ where: { email: { in: emailList } } });
    emails.clear();
  }
}
