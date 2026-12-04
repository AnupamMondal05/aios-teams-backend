import { prisma } from '../../config/database.js';
import { ApiError } from '../../utils/ApiError.js';

export async function searchWorkspace(userId, { q, teamId }) {
  const memberships = await prisma.teamMember.findMany({
    where: { userId, ...(teamId ? { teamId } : {}) },
    select: { teamId: true }
  });
  const teamIds = memberships.map(({ teamId: memberTeamId }) => memberTeamId);
  if (teamId && teamIds.length === 0) throw new ApiError(404, 'Team not found');
  if (teamIds.length === 0) {
    return { query: q, results: { tasks: [], projects: [], meetings: [], members: [] } };
  }

  const [tasks, projects, meetings, members] = await Promise.all([
    prisma.task.findMany({
      where: {
        teamId: { in: teamIds },
        OR: [
          { title: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } }
        ]
      },
      orderBy: { updatedAt: 'desc' },
      take: 5,
      select: {
        id: true,
        title: true,
        status: true,
        priority: true,
        project: { select: { id: true, name: true } },
        team: { select: { id: true, name: true } }
      }
    }),
    prisma.project.findMany({
      where: {
        teamId: { in: teamIds },
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } }
        ]
      },
      orderBy: { updatedAt: 'desc' },
      take: 5,
      select: { id: true, name: true, status: true, teamId: true, team: { select: { name: true } } }
    }),
    prisma.meeting.findMany({
      where: {
        teamId: { in: teamIds },
        OR: [
          { title: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } }
        ]
      },
      orderBy: { scheduledAt: 'desc' },
      take: 5,
      select: {
        id: true,
        title: true,
        scheduledAt: true,
        status: true,
        project: { select: { id: true, name: true } },
        team: { select: { id: true, name: true } }
      }
    }),
    prisma.teamMember.findMany({
      where: {
        teamId: { in: teamIds },
        user: { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }] }
      },
      orderBy: [{ user: { name: 'asc' } }, { userId: 'asc' }],
      take: 5,
      select: {
        role: true,
        team: { select: { id: true, name: true } },
        user: { select: { id: true, name: true, email: true, avatarUrl: true } }
      }
    })
  ]);
  return {
    query: q,
    results: {
      tasks,
      projects,
      meetings,
      members: members.map(({ role, team, user }) => ({ ...user, role, team }))
    }
  };
}
