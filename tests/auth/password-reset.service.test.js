import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    passwordResetToken: { updateMany: vi.fn() },
    $transaction: vi.fn()
  }
}));
vi.mock('../../src/services/email.service.js', () => ({
  sendPasswordReset: vi.fn(),
  sendTeamInvitation: vi.fn()
}));

const { prisma } = await import('../../src/config/database.js');
const { sendPasswordReset } = await import('../../src/services/email.service.js');
const { requestPasswordReset, resetPassword } =
  await import('../../src/modules/auth/auth.service.js');

describe('password reset service', () => {
  let tx;

  beforeEach(() => {
    vi.clearAllMocks();
    tx = {
      passwordResetToken: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn(),
        findUnique: vi.fn(),
      },
      user: { update: vi.fn() },
      session: {
        findMany: vi.fn().mockResolvedValue([]),
        updateMany: vi.fn()
      },
      refreshToken: { updateMany: vi.fn() }
    };
    prisma.$transaction.mockImplementation((operation) => operation(tx));
  });

  it('stores a hash-only, one-hour token and sends its raw value through the email adapter', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'person@example.test'
    });

    await requestPasswordReset(' PERSON@example.test ');

    const [{ resetUrl, expiresAt }] = sendPasswordReset.mock.calls[0];
    const rawToken = new URL(resetUrl).searchParams.get('token');
    const created = tx.passwordResetToken.create.mock.calls[0][0].data;
    expect(created.tokenHash).toBe(createHash('sha256').update(rawToken).digest('hex'));
    expect(created.tokenHash).not.toBe(rawToken);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + 59 * 60 * 1000);
    expect(expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 60 * 60 * 1000);
  });

  it('consumes a valid token once and revokes existing sessions', async () => {
    const rawToken = 'single-use-token';
    tx.passwordResetToken.findUnique.mockResolvedValue({
      id: 'reset-id',
      userId: 'user-id',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null
    });
    tx.passwordResetToken.updateMany
      .mockResolvedValue({ count: 0 })
      .mockResolvedValueOnce({ count: 1 });
    tx.session.findMany.mockResolvedValue([{ id: 'session-id' }]);

    await resetPassword({ token: rawToken, newPassword: 'a-new-valid-password-123' });

    expect(tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'user-id' }, data: { passwordHash: expect.any(String) } })
    );
    expect(tx.session.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ['session-id'] }, revokedAt: null } })
    );
    expect(tx.refreshToken.updateMany).toHaveBeenCalled();

    await expect(
      resetPassword({ token: rawToken, newPassword: 'another-valid-password-456' })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('rejects expired or already-used tokens without changing the password', async () => {
    tx.passwordResetToken.findUnique.mockResolvedValue({
      id: 'reset-id',
      userId: 'user-id',
      expiresAt: new Date(Date.now() - 1),
      usedAt: null
    });

    await expect(
      resetPassword({ token: 'expired-token', newPassword: 'a-new-valid-password-123' })
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(tx.user.update).not.toHaveBeenCalled();
  });
});
