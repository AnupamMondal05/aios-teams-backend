import { Prisma } from '@prisma/client';
import { randomBytes, createHash } from 'node:crypto';
import { prisma } from '../../config/database.js';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { sendTeamInvitation } from '../../services/email.service.js';
import { createTeamInvitationNotification } from '../../services/notification.service.js';
import { recordActivity } from '../../services/audit.service.js';

const publicMemberSelect = {
  id: true,
  email: true,
  name: true,
  avatarUrl: true
};

const invitationSelect = {
  id: true,
  teamId: true,
  email: true,
  role: true,
  expiresAt: true,
  createdAt: true,
  team: { select: { id: true, name: true, description: true } },
  invitedBy: { select: publicMemberSelect }
};

function isPrismaCode(error, code) {
  return error?.code === code;
}

function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

function hashInvitationToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function serializableOptions() {
  return { isolationLevel: Prisma.TransactionIsolationLevel.Serializable };
}

function mapTeamWriteError(error) {
  if (isPrismaCode(error, 'P2002')) {
    throw new ApiError(409, 'The team membership or name conflicts with an existing record');
  }
  if (isPrismaCode(error, 'P2025')) {
    throw new ApiError(404, 'Team not found');
  }
  if (isPrismaCode(error, 'P2034')) {
    throw new ApiError(409, 'The team changed concurrently; retry the request');
  }
  throw error;
}

export async function createTeam(userId, data) {
  return prisma.$transaction(async (tx) => {
    const team = await tx.team.create({
      data: {
        ...data,
        createdById: userId,
        members: { create: { userId, role: 'ADMIN' } }
      },
      select: {
        id: true,
        name: true,
        description: true,
        createdById: true,
        createdAt: true,
        updatedAt: true
      }
    });
    await recordActivity(
      {
        actorUserId: userId,
        teamId: team.id,
        action: 'team.created',
        resourceType: 'team',
        resourceId: team.id,
        summary: `Created team "${team.name}"`
      },
      tx
    );

    return { ...team, role: 'ADMIN' };
  });
}

export async function listTeams(userId) {
  const memberships = await prisma.teamMember.findMany({
    where: { userId },
    orderBy: { joinedAt: 'desc' },
    take: 100,
    select: {
      role: true,
      joinedAt: true,
      team: {
        select: {
          id: true,
          name: true,
          description: true,
          createdById: true,
          createdAt: true,
          updatedAt: true
        }
      }
    }
  });

  return memberships.map(({ role, joinedAt, team }) => ({ ...team, role, joinedAt }));
}

export async function getTeam(teamId) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: {
      id: true,
      name: true,
      description: true,
      createdById: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { members: true, projects: true } }
    }
  });
  if (!team) {
    throw new ApiError(404, 'Team not found');
  }
  return team;
}

export async function updateTeam(teamId, data) {
  try {
    return await prisma.team.update({
      where: { id: teamId },
      data,
      select: {
        id: true,
        name: true,
        description: true,
        createdById: true,
        createdAt: true,
        updatedAt: true
      }
    });
  } catch (error) {
    mapTeamWriteError(error);
  }
}

export async function deleteTeam(teamId) {
  try {
    await prisma.team.delete({ where: { id: teamId } });
  } catch (error) {
    mapTeamWriteError(error);
  }
}

export async function listMembers(teamId) {
  const members = await prisma.teamMember.findMany({
    where: { teamId },
    orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
    select: {
      role: true,
      joinedAt: true,
      user: { select: publicMemberSelect }
    }
  });
  return members.map(({ role, joinedAt, user }) => ({ ...user, role, joinedAt }));
}

export async function createInvitation({
  teamId,
  actorId,
  actorName,
  actorRole,
  email,
  role
}) {
  const normalizedEmail = normalizeEmail(email);
  const invitationRole = role ?? 'MEMBER';

  if (actorRole === 'MANAGER' && invitationRole !== 'MEMBER') {
    throw new ApiError(403, 'Managers can invite members only');
  }

  const existingMember = await prisma.teamMember.findFirst({
    where: { teamId, user: { email: normalizedEmail } },
    select: { id: true }
  });
  if (existingMember) {
    throw new ApiError(409, 'This user is already a team member');
  }

  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: { id: true, name: true }
  });
  if (!team) {
    throw new ApiError(404, 'Team not found');
  }

  const token = randomBytes(32).toString('base64url');
  const tokenHash = hashInvitationToken(token);
  const expiresAt = new Date(Date.now() + env.INVITATION_TTL_HOURS * 60 * 60 * 1000);
  const now = new Date();
  let invitation;

  try {
    invitation = await prisma.$transaction(async (tx) => {
      const previous = await tx.teamInvitation.findUnique({
        where: { teamId_email: { teamId, email: normalizedEmail } },
        select: { id: true, acceptedAt: true, revokedAt: true, expiresAt: true }
      });

      if (previous?.acceptedAt) {
        throw new ApiError(409, 'This invitation has already been accepted');
      }
      if (previous && !previous.revokedAt && previous.expiresAt > now) {
        throw new ApiError(409, 'An active invitation already exists for this email');
      }

      const data = {
        email: normalizedEmail,
        role: invitationRole,
        tokenHash,
        invitedById: actorId,
        expiresAt,
        acceptedById: null,
        acceptedAt: null,
        revokedAt: null
      };

      if (previous) {
        return tx.teamInvitation.update({
          where: { id: previous.id },
          data,
          select: { id: true, email: true, role: true, expiresAt: true }
        });
      }

      return tx.teamInvitation.create({
        data: { teamId, ...data },
        select: { id: true, email: true, role: true, expiresAt: true }
      });
    }, serializableOptions());
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (isPrismaCode(error, 'P2002')) {
      throw new ApiError(409, 'An active invitation already exists for this email');
    }
    if (isPrismaCode(error, 'P2034')) {
      throw new ApiError(409, 'The invitation changed concurrently; retry the request');
    }
    throw error;
  }

  const inviteUrl = new URL('/invitations/accept', `${env.APP_BASE_URL.replace(/\/+$/, '')}/`);
  inviteUrl.searchParams.set('teamId', teamId);
  inviteUrl.searchParams.set('token', token);

  let notification;
  try {
    notification = await createTeamInvitationNotification({
      email: invitation.email,
      teamId,
      teamName: team.name,
      invitationId: invitation.id
    });

    await sendTeamInvitation({
      to: invitation.email,
      teamName: team.name,
      inviterName: actorName,
      inviteUrl: inviteUrl.toString(),
      expiresAt: invitation.expiresAt
    });
  } catch (error) {
    await prisma.$transaction(async (tx) => {
      await tx.teamInvitation.updateMany({
        where: {
          id: invitation.id,
          acceptedAt: null,
          revokedAt: null
        },
        data: { revokedAt: new Date() }
      });

      if (notification) {
        await tx.notification.delete({ where: { id: notification.id } });
      }
    });
    throw error;
  }

  return { ...invitation, inviteUrl: inviteUrl.toString() };
}

export async function respondToInvitation({ teamId, userId, email, token, action }) {
  const invitation = await prisma.teamInvitation.findUnique({
    where: { tokenHash: hashInvitationToken(token) },
    select: {
      id: true,
      teamId: true,
      email: true,
      role: true,
      expiresAt: true,
      acceptedAt: true,
      revokedAt: true
    }
  });

  if (!invitation || invitation.teamId !== teamId || invitation.email !== normalizeEmail(email)) {
    throw new ApiError(404, 'Invitation not found');
  }

  const now = new Date();
  if (invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= now) {
    throw new ApiError(409, 'Invitation is expired or no longer active');
  }

  try {
    await prisma.$transaction(async (tx) => {
      const active = await tx.teamInvitation.updateMany({
        where: {
          id: invitation.id,
          teamId,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: now }
        },
        data:
          action === 'accept'
            ? { acceptedAt: now, acceptedById: userId }
            : { revokedAt: now }
      });

      if (active.count !== 1) {
        throw new ApiError(409, 'Invitation is expired or no longer active');
      }

      if (action === 'accept') {
        await tx.teamMember.create({
          data: { teamId, userId, role: invitation.role }
        });
      }
    }, serializableOptions());
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (isPrismaCode(error, 'P2002')) {
      throw new ApiError(409, 'This user is already a team member');
    }
    if (isPrismaCode(error, 'P2034')) {
      throw new ApiError(409, 'The invitation changed concurrently; retry the request');
    }
    throw error;
  }
}

export async function listMyPendingInvitations(email) {
  return prisma.teamInvitation.findMany({
    where: {
      email: normalizeEmail(email),
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() }
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
    select: invitationSelect
  });
}

export async function listTeamPendingInvitations(teamId) {
  return prisma.teamInvitation.findMany({
    where: {
      teamId,
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() }
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
    select: {
      id: true,
      email: true,
      role: true,
      expiresAt: true,
      createdAt: true,
      invitedBy: { select: publicMemberSelect }
    }
  });
}

export async function respondToInvitationById({ invitationId, userId, email, action }) {
  const normalizedEmail = normalizeEmail(email);
  const now = new Date();
  const invitation = await prisma.teamInvitation.findFirst({
    where: {
      id: invitationId,
      email: normalizedEmail,
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { gt: now }
    },
    select: { id: true, teamId: true, role: true }
  });
  if (!invitation) throw new ApiError(404, 'Invitation not found');

  try {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.teamInvitation.updateMany({
        where: {
          id: invitation.id,
          email: normalizedEmail,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: now }
        },
        data: action === 'accept'
          ? { acceptedAt: now, acceptedById: userId }
          : { revokedAt: now }
      });
      if (updated.count !== 1) throw new ApiError(409, 'Invitation is no longer active');
      if (action === 'accept') {
        await tx.teamMember.create({
          data: { teamId: invitation.teamId, userId, role: invitation.role }
        });
      }
    }, serializableOptions());
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (isPrismaCode(error, 'P2002')) throw new ApiError(409, 'This user is already a team member');
    if (isPrismaCode(error, 'P2034')) throw new ApiError(409, 'The invitation changed concurrently; retry');
    throw error;
  }
}

export async function revokeTeamInvitation(teamId, invitationId, actorRole) {
  const updated = await prisma.teamInvitation.updateMany({
    where: {
      id: invitationId,
      teamId,
      ...(actorRole === 'MANAGER' ? { role: 'MEMBER' } : {}),
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() }
    },
    data: { revokedAt: new Date() }
  });
  if (updated.count !== 1) throw new ApiError(404, 'Pending invitation not found');
}

async function assertCanManageTarget(tx, { teamId, actorRole, targetUserId, nextRole }) {
  const target = await tx.teamMember.findUnique({
    where: { teamId_userId: { teamId, userId: targetUserId } },
    select: { role: true }
  });
  if (!target) {
    throw new ApiError(404, 'Team member not found');
  }

  if (actorRole === 'MANAGER' && (target.role !== 'MEMBER' || nextRole === 'ADMIN')) {
    throw new ApiError(403, 'Managers can manage members only');
  }

  if (
    target.role === 'ADMIN' &&
    nextRole !== undefined &&
    nextRole !== 'ADMIN'
  ) {
    const admins = await tx.teamMember.count({ where: { teamId, role: 'ADMIN' } });
    if (admins <= 1) {
      throw new ApiError(409, 'The last team admin cannot be demoted or removed');
    }
  }

  return target;
}

export async function removeMember({ teamId, actorRole, targetUserId }) {
  try {
    await prisma.$transaction(async (tx) => {
      await assertCanManageTarget(tx, {
        teamId,
        actorRole,
        targetUserId,
        nextRole: null
      });
      await tx.teamMember.delete({
        where: { teamId_userId: { teamId, userId: targetUserId } }
      });
    }, serializableOptions());
  } catch (error) {
    mapTeamWriteError(error);
  }
}

export async function updateMemberRole({ teamId, actorRole, targetUserId, role }) {
  try {
    return await prisma.$transaction(async (tx) => {
      const target = await assertCanManageTarget(tx, {
        teamId,
        actorRole,
        targetUserId,
        nextRole: role
      });

      if (target.role === role) {
        return { userId: targetUserId, role };
      }

      return tx.teamMember.update({
        where: { teamId_userId: { teamId, userId: targetUserId } },
        data: { role },
        select: { userId: true, role: true }
      });
    }, serializableOptions());
  } catch (error) {
    mapTeamWriteError(error);
  }
}
