import { prisma } from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { verifyAccessToken } from '../utils/generateToken.js';

export const authenticate = asyncHandler(async (req, _res, next) => {
  const authorization = req.get('authorization');
  const [scheme, token, ...extra] = authorization?.split(' ') ?? [];

  if (scheme !== 'Bearer' || !token || extra.length > 0) {
    throw new ApiError(401, 'Authentication required');
  }

  let claims;
  try {
    claims = verifyAccessToken(token);
  } catch {
    throw new ApiError(401, 'Invalid or expired access token');
  }

  if (typeof claims === 'string' || typeof claims.sub !== 'string' || typeof claims.sid !== 'string') {
    throw new ApiError(401, 'Invalid access token');
  }

  const session = await prisma.session.findFirst({
    where: {
      id: claims.sid,
      userId: claims.sub,
      revokedAt: null,
      expiresAt: { gt: new Date() }
    },
    select: {
      id: true,
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          avatarUrl: true,
          createdAt: true,
          updatedAt: true
        }
      }
    }
  });

  if (!session) {
    throw new ApiError(401, 'Session is no longer active');
  }

  req.auth = {
    userId: session.user.id,
    sessionId: session.id,
    user: session.user
  };
  next();
});
