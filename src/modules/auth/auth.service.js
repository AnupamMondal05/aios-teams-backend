import bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { prisma } from '../../config/database.js';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import {
  createRefreshToken,
  generateAccessToken,
  hashRefreshToken
} from '../../utils/generateToken.js';
import { sendPasswordReset } from '../../services/email.service.js';

const PASSWORD_ROUNDS = 12;

export function toPublicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}

function getTokenExpiry() {
  return new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}

async function createSession(user, clientMetadata) {
  const refreshToken = createRefreshToken();
  const sessionId = randomUUID();
  const expiresAt = getTokenExpiry();

  await prisma.$transaction(async (tx) => {
    await tx.session.create({
      data: {
        id: sessionId,
        userId: user.id,
        expiresAt,
        userAgent: clientMetadata.userAgent?.slice(0, 512),
        ipAddress: clientMetadata.ipAddress?.slice(0, 64)
      }
    });

    await tx.refreshToken.create({
      data: {
        sessionId,
        tokenHash: hashRefreshToken(refreshToken),
        expiresAt
      }
    });
  });

  return {
    user: toPublicUser(user),
    accessToken: generateAccessToken(user.id, sessionId),
    refreshToken
  };
}

function isUniqueConstraintError(error) {
  return error?.code === 'P2002';
}

export async function register({ email, password, name }, clientMetadata = {}) {
  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, PASSWORD_ROUNDS);

  let user;
  try {
    user = await prisma.user.create({
      data: { email: normalizedEmail, passwordHash, name }
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError(409, 'An account with this email already exists');
    }
    throw error;
  }

  return createSession(user, clientMetadata);
}

export async function login({ email, password }, clientMetadata = {}) {
  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() }
  });

  if (!user) {
    await bcrypt.hash(password, PASSWORD_ROUNDS);
  }
  const passwordMatches = user ? await bcrypt.compare(password, user.passwordHash) : false;

  if (!user || !passwordMatches) {
    throw new ApiError(401, 'Invalid email or password');
  }

  return createSession(user, clientMetadata);
}

async function revokeSession(sessionId) {
  const now = new Date();
  await prisma.$transaction([
    prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: now }
    }),
    prisma.refreshToken.updateMany({
      where: { sessionId, revokedAt: null },
      data: { revokedAt: now }
    })
  ]);
}

class RefreshTokenRaceError extends Error {}

export async function refresh(refreshToken) {
  if (!refreshToken) {
    throw new ApiError(401, 'Refresh token is required');
  }

  const currentToken = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(refreshToken) },
    include: { session: { include: { user: true } } }
  });

  if (!currentToken) {
    throw new ApiError(401, 'Invalid refresh token');
  }

  const now = new Date();
  const tokenWasUsed =
    currentToken.usedAt !== null ||
    currentToken.revokedAt !== null ||
    currentToken.replacedByTokenId !== null;

  if (tokenWasUsed) {
    await revokeSession(currentToken.sessionId);
    throw new ApiError(401, 'Invalid refresh token');
  }

  if (
    currentToken.session.revokedAt ||
    currentToken.expiresAt <= now ||
    currentToken.session.expiresAt <= now
  ) {
    await revokeSession(currentToken.sessionId);
    throw new ApiError(401, 'Invalid refresh token');
  }

  const nextRefreshToken = createRefreshToken();
  const nextRefreshTokenId = randomUUID();
  const expiresAt = getTokenExpiry();

  try {
    await prisma.$transaction(async (tx) => {
      await tx.refreshToken.create({
        data: {
          id: nextRefreshTokenId,
          sessionId: currentToken.sessionId,
          tokenHash: hashRefreshToken(nextRefreshToken),
          expiresAt
        }
      });

      const claimed = await tx.refreshToken.updateMany({
        where: {
          id: currentToken.id,
          usedAt: null,
          revokedAt: null,
          replacedByTokenId: null,
          expiresAt: { gt: now }
        },
        data: {
          usedAt: now,
          replacedByTokenId: nextRefreshTokenId
        }
      });

      if (claimed.count !== 1) {
        throw new RefreshTokenRaceError();
      }

      const activeSession = await tx.session.updateMany({
        where: {
          id: currentToken.sessionId,
          revokedAt: null,
          expiresAt: { gt: now }
        },
        data: { lastUsedAt: now, expiresAt }
      });

      if (activeSession.count !== 1) {
        throw new RefreshTokenRaceError();
      }
    });
  } catch (error) {
    if (error instanceof RefreshTokenRaceError) {
      await revokeSession(currentToken.sessionId);
      throw new ApiError(401, 'Invalid refresh token');
    }
    throw error;
  }

  return {
    user: toPublicUser(currentToken.session.user),
    accessToken: generateAccessToken(currentToken.session.userId, currentToken.sessionId),
    refreshToken: nextRefreshToken
  };
}

export async function logout(refreshToken) {
  if (!refreshToken) {
    return;
  }

  const storedToken = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(refreshToken) },
    select: { sessionId: true }
  });

  if (storedToken) {
    await revokeSession(storedToken.sessionId);
  }
}

function hashPasswordResetToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export async function requestPasswordReset(email) {
  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { id: true, email: true }
  });
  if (!user) return;

  const token = randomBytes(32).toString('base64url');
  const tokenHash = hashPasswordResetToken(token);
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() }
    });
    await tx.passwordResetToken.create({
      data: { userId: user.id, tokenHash, expiresAt }
    });
  });

  const resetUrl = new URL('/reset-password', `${env.APP_BASE_URL.replace(/\/+$/, '')}/`);
  resetUrl.searchParams.set('token', token);
  try {
    await sendPasswordReset({ to: user.email, resetUrl: resetUrl.toString(), expiresAt });
  } catch (error) {
    console.error(`Password reset email delivery failed (${error?.name || 'Error'}).`);
    await prisma.passwordResetToken.updateMany({
      where: { tokenHash, usedAt: null },
      data: { usedAt: new Date() }
    });
  }
}

export async function resetPassword({ token, newPassword }) {
  const tokenHash = hashPasswordResetToken(token);
  const now = new Date();
  const passwordHash = await bcrypt.hash(newPassword, PASSWORD_ROUNDS);
  await prisma.$transaction(async (tx) => {
    const resetToken = await tx.passwordResetToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, expiresAt: true, usedAt: true }
    });
    if (!resetToken || resetToken.usedAt || resetToken.expiresAt <= now) {
      throw new ApiError(400, 'Password reset link is invalid or expired');
    }

    const claimed = await tx.passwordResetToken.updateMany({
      where: {
        id: resetToken.id,
        usedAt: null,
        expiresAt: { gt: now }
      },
      data: { usedAt: now }
    });
    if (claimed.count !== 1) {
      throw new ApiError(400, 'Password reset link is invalid or expired');
    }

    await tx.user.update({
      where: { id: resetToken.userId },
      data: { passwordHash }
    });
    const sessions = await tx.session.findMany({
      where: { userId: resetToken.userId },
      select: { id: true }
    });
    const sessionIds = sessions.map(({ id }) => id);
    await tx.session.updateMany({
      where: { id: { in: sessionIds }, revokedAt: null },
      data: { revokedAt: now }
    });
    await tx.refreshToken.updateMany({
      where: { sessionId: { in: sessionIds }, revokedAt: null },
      data: { revokedAt: now }
    });
    await tx.passwordResetToken.updateMany({
      where: { userId: resetToken.userId, usedAt: null },
      data: { usedAt: now }
    });
  });
}

export async function changePassword(userId, { currentPassword, newPassword }) {
  const user = await prisma.user.findUnique({ where: { id: userId } });

  if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new ApiError(400, 'Current password is incorrect');
  }

  if (currentPassword === newPassword) {
    throw new ApiError(400, 'New password must be different from the current password');
  }

  const now = new Date();
  const passwordHash = await bcrypt.hash(newPassword, PASSWORD_ROUNDS);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash } });
    const sessions = await tx.session.findMany({
      where: { userId },
      select: { id: true }
    });
    const sessionIds = sessions.map((session) => session.id);

    await tx.session.updateMany({
      where: { id: { in: sessionIds }, revokedAt: null },
      data: { revokedAt: now }
    });

    await tx.refreshToken.updateMany({
      where: { sessionId: { in: sessionIds }, revokedAt: null },
      data: { revokedAt: now }
    });
  });
}
