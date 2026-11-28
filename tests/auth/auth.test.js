import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../../src/config/database.js';
import { app } from '../../src/app.js';

const integrationEnabled = Boolean(process.env.TEST_DATABASE_URL);
const createdEmails = new Set();
const password = 'correct-horse-battery-42';

function uniqueEmail() {
  const email = `auth-${randomUUID()}@example.test`;
  createdEmails.add(email);
  return email;
}

async function createUser(email = uniqueEmail()) {
  return prisma.user.create({
    data: {
      email,
      name: 'Test User',
      passwordHash: await bcrypt.hash(password, 4)
    }
  });
}

function refreshCookie(response) {
  const header = response.headers['set-cookie']?.find((value) => value.startsWith('refreshToken='));
  return header?.split(';', 1)[0];
}

describe.skipIf(!integrationEnabled)('authentication integration', () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterEach(async () => {
    if (createdEmails.size > 0) {
      await prisma.user.deleteMany({ where: { email: { in: [...createdEmails] } } });
      createdEmails.clear();
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('registers a user, hashes the password, and returns an access token', async () => {
    const email = uniqueEmail();
    const response = await request(app).post('/api/v1/auth/register').send({
      email: email.toUpperCase(),
      password,
      name: 'Test User'
    });

    expect(response.status).toBe(201);
    expect(response.body.data.user.email).toBe(email);
    expect(response.body.data.accessToken).toEqual(expect.any(String));
    expect(response.body.data.user).not.toHaveProperty('passwordHash');
    expect(refreshCookie(response)).toMatch(/^refreshToken=/);
    const storedUser = await prisma.user.findUnique({ where: { email } });
    expect(storedUser.passwordHash).not.toBe(password);
    expect(await bcrypt.compare(password, storedUser.passwordHash)).toBe(true);
  });

  it('logs in with valid credentials and rejects invalid credentials', async () => {
    const user = await createUser();
    const validResponse = await request(app).post('/api/v1/auth/login').send({
      email: user.email,
      password
    });
    const invalidResponse = await request(app).post('/api/v1/auth/login').send({
      email: user.email,
      password: 'wrong-password'
    });

    expect(validResponse.status).toBe(200);
    expect(validResponse.body.data.accessToken).toEqual(expect.any(String));
    expect(invalidResponse.status).toBe(401);
    expect(invalidResponse.body.message).toBe('Invalid email or password');
  });

  it('protects private endpoints and exposes only the authenticated user', async () => {
    const user = await createUser();
    const unauthenticated = await request(app).get('/api/v1/users/me');
    const login = await request(app).post('/api/v1/auth/login').send({
      email: user.email,
      password
    });
    const authenticated = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.body.data.accessToken}`);

    expect(unauthenticated.status).toBe(401);
    expect(authenticated.status).toBe(200);
    expect(authenticated.body.data.user.id).toBe(user.id);
    expect(authenticated.body.data.user).not.toHaveProperty('passwordHash');
  });

  it('rotates refresh tokens and revokes the session when a consumed token is reused', async () => {
    const email = uniqueEmail();
    const agent = request.agent(app);
    const registration = await agent.post('/api/v1/auth/register').send({
      email,
      password,
      name: 'Refresh Test'
    });
    const originalCookie = refreshCookie(registration);
    const rotated = await agent.post('/api/v1/auth/refresh');

    expect(rotated.status).toBe(200);
    expect(refreshCookie(rotated)).toBeTruthy();
    expect(refreshCookie(rotated)).not.toBe(originalCookie);

    const replay = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', originalCookie);
    const revokedAccess = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${registration.body.data.accessToken}`);

    expect(replay.status).toBe(401);
    expect(revokedAccess.status).toBe(401);
  });

  it('logs out and immediately revokes the session access token', async () => {
    const email = uniqueEmail();
    const agent = request.agent(app);
    const registration = await agent.post('/api/v1/auth/register').send({
      email,
      password,
      name: 'Logout Test'
    });
    const logout = await agent.post('/api/v1/auth/logout');
    const protectedResponse = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${registration.body.data.accessToken}`);

    expect(logout.status).toBe(200);
    expect(protectedResponse.status).toBe(401);
  });
});
