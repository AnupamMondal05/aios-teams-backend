import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { ApiError } from '../../utils/ApiError.js';
import { listRecentActivities } from '../../services/audit.service.js';

function createdAtFilter({ from, to }) {
  if (!from && !to) {
    return {};
  }
  return {
    createdAt: {
      ...(from ? { gte: from } : {}),
      ...(to ? { lte: to } : {})
    }
  };
}

export async function resolveDashboardScope(userId, filters) {
  const memberships = await prisma.teamMember.findMany({
    where: { userId },
    select: { teamId: true }
  });
  let teamIds = memberships.map(({ teamId }) => teamId);

  if (filters.teamId) {
    if (!teamIds.includes(filters.teamId)) {
      throw new ApiError(404, 'Team not found');
    }
    teamIds = [filters.teamId];
  }

  if (filters.projectId) {
    const project = await prisma.project.findUnique({
      where: { id: filters.projectId },
      select: { id: true, teamId: true }
    });
    if (!project || !teamIds.includes(project.teamId)) {
      throw new ApiError(404, 'Project not found');
    }
    if (filters.teamId && project.teamId !== filters.teamId) {
      throw new ApiError(404, 'Project not found');
    }
    return { teamIds: [project.teamId], projectId: project.id };
  }

  return { teamIds, projectId: undefined };
}

function taskWhere(scope, filters) {
  return {
    teamId: { in: scope.teamIds },
    ...(scope.projectId ? { projectId: scope.projectId } : {}),
    ...createdAtFilter(filters)
  };
}

async function getStatusCounts(where) {
  const grouped = await prisma.task.groupBy({
    by: ['status'],
    where,
    _count: { _all: true }
  });
  return Object.fromEntries(grouped.map(({ status, _count }) => [status, _count._all]));
}

function getTaskStats(statusCounts, overdue) {
  const completed = statusCounts.COMPLETED ?? 0;
  const pending = statusCounts.TODO ?? 0;
  const inProgress = statusCounts.IN_PROGRESS ?? 0;
  return {
    total: completed + pending + inProgress,
    completed,
    pending,
    inProgress,
    overdue
  };
}

async function getDeadlines(scope, filters, limit = 5) {
  const now = new Date();
  const deadlines = await prisma.task.findMany({
    where: {
      ...taskWhere(scope, filters),
      status: { not: 'COMPLETED' },
      dueDate: {
        gte: now,
        lte: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
      }
    },
    orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
    take: limit,
    select: {
      id: true,
      title: true,
      status: true,
      priority: true,
      dueDate: true,
      assignee: { select: { id: true, name: true } },
      project: { select: { id: true, name: true } },
      team: { select: { id: true, name: true } }
    }
  });
  return deadlines;
}

async function getRecentMeetings(scope, filters, limit = 5) {
  if (scope.teamIds.length === 0) return [];
  return prisma.meeting.findMany({
    where: {
      teamId: { in: scope.teamIds },
      ...(scope.projectId ? { projectId: scope.projectId } : {}),
      ...createdAtFilter(filters)
    },
    orderBy: [{ scheduledAt: 'desc' }, { id: 'asc' }],
    take: limit,
    select: {
      id: true,
      title: true,
      scheduledAt: true,
      status: true,
      processingStatus: true,
      project: { select: { id: true, name: true } }
    }
  });
}

async function getRecentSummaries(scope, filters, limit = 5) {
  if (scope.teamIds.length === 0) return [];
  return prisma.meetingSummary.findMany({
    where: {
      meeting: {
        teamId: { in: scope.teamIds },
        ...(scope.projectId ? { projectId: scope.projectId } : {})
      },
      ...createdAtFilter(filters)
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take: limit,
    select: {
      id: true,
      meetingId: true,
      version: true,
      content: true,
      createdAt: true,
      meeting: { select: { title: true, project: { select: { id: true, name: true } } } }
    }
  });
}

export async function getProjectCompletions(scope, filters) {
  if (scope.teamIds.length === 0) return [];
  const grouped = await prisma.task.groupBy({
    by: ['projectId', 'status'],
    where: taskWhere(scope, filters),
    _count: { _all: true }
  });
  const projects = await prisma.project.findMany({
    where: {
      teamId: { in: scope.teamIds },
      ...(scope.projectId ? { id: scope.projectId } : {})
    },
    select: { id: true, name: true, teamId: true }
  });
  const counts = new Map();
  for (const { projectId, status, _count } of grouped) {
    const value = counts.get(projectId) ?? { total: 0, completed: 0 };
    value.total += _count._all;
    if (status === 'COMPLETED') value.completed += _count._all;
    counts.set(projectId, value);
  }
  return projects.map((project) => {
    const value = counts.get(project.id) ?? { total: 0, completed: 0 };
    return {
      ...project,
      ...value,
      percentComplete: value.total === 0 ? 0 : Math.round((value.completed / value.total) * 100)
    };
  });
}

function comparisonWindows(filters) {
  const now = new Date();
  const end = filters.to ?? now;
  const start = filters.from ?? new Date(end.getTime() - 7 * 24 * 60 * 60 * 1000);
  const duration = Math.max(1, end.getTime() - start.getTime());
  return {
    current: { start, end },
    previous: {
      start: new Date(start.getTime() - duration),
      end: new Date(start.getTime() - 1)
    }
  };
}

async function getDashboardComparisons(scope, filters) {
  const windows = comparisonWindows(filters);
  const baseWhere = {
    teamId: { in: scope.teamIds },
    ...(scope.projectId ? { projectId: scope.projectId } : {})
  };
  const [createdCurrent, createdPrevious, completedCurrent, completedPrevious] =
    await Promise.all([
      prisma.task.count({
        where: { ...baseWhere, createdAt: { gte: windows.current.start, lte: windows.current.end } }
      }),
      prisma.task.count({
        where: { ...baseWhere, createdAt: { gte: windows.previous.start, lte: windows.previous.end } }
      }),
      prisma.task.count({
        where: {
          ...baseWhere,
          status: 'COMPLETED',
          updatedAt: { gte: windows.current.start, lte: windows.current.end }
        }
      }),
      prisma.task.count({
        where: {
          ...baseWhere,
          status: 'COMPLETED',
          updatedAt: { gte: windows.previous.start, lte: windows.previous.end }
        }
      })
    ]);
  return {
    createdTasks: { current: createdCurrent, previous: createdPrevious },
    completedTasks: { current: completedCurrent, previous: completedPrevious },
    period: windows
  };
}

async function getWeeklyTaskActivity(scope, filters) {
  if (scope.teamIds.length === 0) return [];
  const weeks = filters.weeks ?? 8;
  const seriesEnd = filters.to ?? new Date();
  const projectCondition = scope.projectId
    ? Prisma.sql`AND events."projectId" = ${scope.projectId}::uuid`
    : Prisma.empty;
  const fromCondition = filters.from
    ? Prisma.sql`AND events.event_at >= ${filters.from}`
    : Prisma.empty;
  const toCondition = filters.to
    ? Prisma.sql`AND events.event_at <= ${filters.to}`
    : Prisma.empty;

  const rows = await prisma.$queryRaw(Prisma.sql`
    WITH weeks AS (
      SELECT generate_series(
        date_trunc('week', ${seriesEnd}) - ((${weeks} - 1) * interval '1 week'),
        date_trunc('week', ${seriesEnd}),
        interval '1 week'
      ) AS week
    ),
    events AS (
      SELECT t."createdAt" AS event_at, 'created'::text AS kind, t."teamId", t."projectId"
      FROM "Task" t
      WHERE t."teamId" IN (${Prisma.join(scope.teamIds.map((id) => Prisma.sql`${id}::uuid`))})
      UNION ALL
      SELECT t."updatedAt" AS event_at, 'completed'::text AS kind, t."teamId", t."projectId"
      FROM "Task" t
      WHERE t."teamId" IN (${Prisma.join(scope.teamIds.map((id) => Prisma.sql`${id}::uuid`))})
        AND t."status" = 'COMPLETED'
    )
    SELECT weeks.week,
      COUNT(events.event_at) FILTER (
        WHERE events.kind = 'created'
          AND events.event_at >= weeks.week
          AND events.event_at < weeks.week + interval '1 week'
          ${fromCondition} ${toCondition}
      )::int AS created,
      COUNT(events.event_at) FILTER (
        WHERE events.kind = 'completed'
          AND events.event_at >= weeks.week
          AND events.event_at < weeks.week + interval '1 week'
          ${fromCondition} ${toCondition}
      )::int AS completed
    FROM weeks
    LEFT JOIN events
      ON events.event_at >= weeks.week
      AND events.event_at < weeks.week + interval '1 week'
      AND events."teamId" IN (${Prisma.join(scope.teamIds.map((id) => Prisma.sql`${id}::uuid`))})
      ${projectCondition}
    GROUP BY weeks.week
    ORDER BY weeks.week
  `);
  return rows.map(({ week, created, completed }) => ({
    week: new Date(week).toISOString(),
    created: Number(created),
    completed: Number(completed)
  }));
}

export async function getOverview(userId, filters) {
  const scope = await resolveDashboardScope(userId, filters);
  if (scope.teamIds.length === 0) {
    return {
      tasks: getTaskStats({}, 0),
      upcomingDeadlineCount: 0,
      upcomingDeadlines: [],
      recentMeetings: [],
      recentActivities: [],
      recentSummaries: [],
      projectCompletion: [],
      trends: {
        createdTasks: { current: 0, previous: 0 },
        completedTasks: { current: 0, previous: 0 }
      },
      weeklyTaskActivity: []
    };
  }

  const where = taskWhere(scope, filters);
  const now = new Date();
  const [
    statusCounts,
    overdue,
    upcomingDeadlineCount,
    upcomingDeadlines,
    recentMeetings,
    recentActivities,
    recentSummaries,
    projectCompletion,
    trends,
    weeklyTaskActivity
  ] = await Promise.all([
    getStatusCounts(where),
    prisma.task.count({
      where: {
        ...where,
        status: { not: 'COMPLETED' },
        dueDate: { lt: now }
      }
    }),
    prisma.task.count({
      where: {
        ...where,
        status: { not: 'COMPLETED' },
        dueDate: {
          gte: now,
          lte: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
        }
      }
    }),
    getDeadlines(scope, filters),
    getRecentMeetings(scope, filters),
    listRecentActivities({ ...scope, ...filters, limit: 10 }),
    getRecentSummaries(scope, filters),
    getProjectCompletions(scope, filters),
    getDashboardComparisons(scope, filters),
    getWeeklyTaskActivity(scope, filters)
  ]);
  return {
    tasks: getTaskStats(statusCounts, overdue),
    upcomingDeadlineCount,
    upcomingDeadlines,
    recentMeetings,
    recentActivities,
    recentSummaries,
    projectCompletion,
    trends,
    weeklyTaskActivity
  };
}

export async function getDashboardTasks(userId, filters) {
  const scope = await resolveDashboardScope(userId, filters);
  if (scope.teamIds.length === 0) {
    const meta = { page: filters.page, limit: filters.limit, total: 0, totalPages: 0 };
    return { items: [], meta, tasks: [], pagination: meta };
  }

  const where = taskWhere(scope, filters);
  const [tasks, total] = await prisma.$transaction([
    prisma.task.findMany({
      where,
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
      select: {
        id: true,
        title: true,
        status: true,
        priority: true,
        dueDate: true,
        assignee: { select: { id: true, name: true } },
        project: { select: { id: true, name: true } },
        team: { select: { id: true, name: true } }
      }
    }),
    prisma.task.count({ where })
  ]);
  return {
    items: tasks,
    meta: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages: Math.ceil(total / filters.limit)
    },
    tasks,
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages: Math.ceil(total / filters.limit)
    }
  };
}

export async function getTeamProductivity(userId, filters) {
  const scope = await resolveDashboardScope(userId, filters);
  if (scope.teamIds.length === 0) return { teams: [], members: [] };
  const where = taskWhere(scope, filters);
  const [teamGroups, memberGroups, memberships] = await Promise.all([
    prisma.task.groupBy({ by: ['teamId', 'status'], where, _count: { _all: true } }),
    prisma.task.groupBy({
      by: ['teamId', 'assigneeId', 'status'],
      where: { ...where, assigneeId: { not: null } },
      _count: { _all: true }
    }),
    prisma.teamMember.findMany({
      where: { teamId: { in: scope.teamIds } },
      select: {
        teamId: true,
        user: { select: { id: true, name: true, avatarUrl: true } }
      }
    })
  ]);
  const teamIds = scope.teamIds;
  const [teams] = await Promise.all([
    teamIds.length
      ? prisma.team.findMany({ where: { id: { in: teamIds } }, select: { id: true, name: true } })
      : []
  ]);

  const teamCounts = new Map();
  for (const { teamId, status, _count } of teamGroups) {
    const value = teamCounts.get(teamId) ?? { total: 0, completed: 0, inProgress: 0, pending: 0 };
    value.total += _count._all;
    if (status === 'COMPLETED') value.completed += _count._all;
    else if (status === 'IN_PROGRESS') value.inProgress += _count._all;
    else value.pending += _count._all;
    teamCounts.set(teamId, value);
  }
  const memberCounts = new Map();
  for (const { teamId, assigneeId, status, _count } of memberGroups) {
    const key = `${teamId}:${assigneeId}`;
    const value = memberCounts.get(key) ?? { teamId, userId: assigneeId, total: 0, completed: 0, inProgress: 0, pending: 0 };
    value.total += _count._all;
    if (status === 'COMPLETED') value.completed += _count._all;
    else if (status === 'IN_PROGRESS') value.inProgress += _count._all;
    else value.pending += _count._all;
    memberCounts.set(key, value);
  }
  const teamById = new Map(teams.map((team) => [team.id, team]));
  const teamsWithProductivity = teamIds.map((teamId) => {
    const counts = teamCounts.get(teamId) ?? {
      total: 0,
      completed: 0,
      inProgress: 0,
      pending: 0
    };
    return {
      ...teamById.get(teamId),
      ...counts,
      completionPercent: counts.total === 0
        ? 0
        : Math.round((counts.completed / counts.total) * 100)
    };
  });
  const members = memberships.map(({ teamId, user }) => {
    const counts = memberCounts.get(`${teamId}:${user.id}`) ?? {
      teamId,
      total: 0,
      completed: 0,
      inProgress: 0,
      pending: 0
    };
    return {
      teamId,
      user,
      total: counts.total,
      completed: counts.completed,
      inProgress: counts.inProgress,
      pending: counts.pending,
      completionPercent: counts.total === 0 ? 0 : Math.round((counts.completed / counts.total) * 100),
      contributionPercent: (teamCounts.get(teamId)?.completed ?? 0) === 0
        ? 0
        : Math.round((counts.completed / teamCounts.get(teamId).completed) * 100)
    };
  });

  return {
    teams: teamsWithProductivity,
    members
  };
}

export async function getUpcomingDeadlines(userId, filters) {
  const scope = await resolveDashboardScope(userId, filters);
  if (scope.teamIds.length === 0) return [];
  return getDeadlines(scope, filters, filters.limit);
}

export async function getRecentActivities(userId, filters) {
  const scope = await resolveDashboardScope(userId, filters);
  return listRecentActivities({ ...scope, ...filters, limit: filters.limit });
}
