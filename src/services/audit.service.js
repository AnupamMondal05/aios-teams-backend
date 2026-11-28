import { prisma } from '../config/database.js';

export async function recordActivity(
  {
    actorUserId = null,
    teamId = null,
    action,
    resourceType,
    resourceId = null,
    summary,
    metadata
  },
  db = prisma
) {
  return db.auditLog.create({
    data: {
      actorUserId,
      teamId,
      action,
      resourceType,
      resourceId,
      summary,
      ...(metadata === undefined ? {} : { metadata })
    }
  });
}

export async function listRecentActivities({ teamIds, projectId, from, to, limit = 20 }) {
  if (teamIds.length === 0) {
    return [];
  }

  const where = {
    teamId: { in: teamIds },
    ...(projectId
      ? {
          metadata: {
            path: ['projectId'],
            equals: projectId
          }
        }
      : {}),
    ...(from || to
      ? {
          createdAt: {
            ...(from ? { gte: from } : {}),
            ...(to ? { lte: to } : {})
          }
        }
      : {})
  };

  return prisma.auditLog.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take: limit,
    select: {
      id: true,
      action: true,
      resourceType: true,
      resourceId: true,
      summary: true,
      metadata: true,
      createdAt: true,
      actor: { select: { id: true, name: true, avatarUrl: true } }
    }
  });
}
