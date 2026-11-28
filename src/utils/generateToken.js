import jwt from 'jsonwebtoken';
import { randomBytes, createHash } from 'node:crypto';
import { env } from '../config/env.js';

const TOKEN_ISSUER = 'aios-teams-api';
const TOKEN_AUDIENCE = 'aios-teams-client';

export function generateAccessToken(userId, sessionId) {
  return jwt.sign(
    { sid: sessionId },
    env.JWT_ACCESS_SECRET,
    {
      algorithm: 'HS256',
      audience: TOKEN_AUDIENCE,
      expiresIn: env.ACCESS_TOKEN_TTL,
      issuer: TOKEN_ISSUER,
      subject: userId
    }
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_ACCESS_SECRET, {
    algorithms: ['HS256'],
    audience: TOKEN_AUDIENCE,
    issuer: TOKEN_ISSUER
  });
}

export function createRefreshToken() {
  return randomBytes(48).toString('base64url');
}

export function hashRefreshToken(token) {
  return createHash('sha256').update(token).digest('hex');
}
