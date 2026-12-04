import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { ApiError } from '../../utils/ApiError.js';
import { createSignedAudioUrl, deleteStoredAudio, uploadMeetingAudio } from '../../services/storage.service.js';
import { recordActivity } from '../../services/audit.service.js';

const meetingSelect = {
  id: true,
  teamId: true,
  title: true,
  description: true,
  projectId: true,
  createdById: true,
  scheduledAt: true,
  duration: true,
  status: true,
  storagePath: true,
  audioUrl: true,
  mimeType: true,
  size: true,
  metadata: true,
  processingStatus: true,
  createdAt: true,
  updatedAt: true
};

const meetingWithRelationsSelect = {
  ...meetingSelect,
  project: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true, email: true } },
  participants: {
    select: {
      user: { select: { id: true, name: true, email: true, avatarUrl: true } }
    }
  }
};

const serializableOptions = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable };

function mapMeetingError(error) {
  if (error?.code === 'P2025') {
    throw new ApiError(404, 'Meeting not found');
  }
  if (error?.code === 'P2034') {
    throw new ApiError(409, 'Meeting changed concurrently; retry the request');
  }
  if (error?.code === 'P2002') {
    throw new ApiError(409, 'A duplicate meeting participant was submitted');
  }
  throw error;
}

function serializeMeeting(meeting, audioUrl = null) {
  return {
    ...meeting,
    size: meeting.size === null ? null : Number(meeting.size),
    audioUrl,
    participants: meeting.participants?.map(({ user }) => user)
  };
}

async function assertProjectMembership(tx, projectId, userId) {
  const project = await tx.project.findUnique({
    where: { id: projectId },
    select: { id: true, teamId: true }
  });
  if (!project) {
    throw new ApiError(404, 'Project not found');
  }
  const member = await tx.teamMember.findUnique({
    where: { teamId_userId: { teamId: project.teamId, userId } },
    select: { id: true }
  });
  if (!member) {
    throw new ApiError(404, 'Project not found');
  }
  return project;
}

export async function createMeeting(projectId, userId, data) {
  const meeting = await prisma.$transaction(async (tx) => {
    const project = await assertProjectMembership(tx, projectId, userId);
    const meeting = await tx.meeting.create({
      data: {
        ...data,
        projectId: project.id,
        teamId: project.teamId,
        createdById: userId,
        participants: { create: { userId } }
      },
      select: meetingWithRelationsSelect
    });
    await recordActivity(
      {
        actorUserId: userId,
        teamId: project.teamId,
        action: 'meeting.created',
        resourceType: 'meeting',
        resourceId: meeting.id,
        summary: `Created meeting "${meeting.title}"`,
        metadata: { projectId: project.id }
      },
      tx
    );
    return meeting;
  });
  return serializeMeeting(meeting);
}

export async function listProjectMeetings(projectId) {
  const meetings = await prisma.meeting.findMany({
    where: { projectId },
    orderBy: [{ scheduledAt: 'desc' }, { id: 'asc' }],
    take: 100,
    select: meetingWithRelationsSelect
  });
  return meetings.map((meeting) => serializeMeeting(meeting));
}

export async function listMeetings(userId, filters) {
  const memberships = await prisma.teamMember.findMany({
    where: {
      userId,
      ...(filters.teamId ? { teamId: filters.teamId } : {})
    },
    select: { teamId: true, role: true }
  });
  const teamIds = memberships.map(({ teamId }) => teamId);
  const teamRoles = new Map(memberships.map(({ teamId, role }) => [teamId, role]));
  if (filters.teamId && teamIds.length === 0) throw new ApiError(404, 'Team not found');
  if (filters.projectId) {
    const project = await prisma.project.findFirst({
      where: { id: filters.projectId, teamId: { in: teamIds } },
      select: { id: true }
    });
    if (!project) throw new ApiError(404, 'Project not found');
  }
  if (teamIds.length === 0) {
    return { items: [], meta: { page: filters.page, limit: filters.limit, total: 0, totalPages: 0 }, meetings: [], pagination: { page: filters.page, limit: filters.limit, total: 0, totalPages: 0 } };
  }
  const now = new Date();
  const lowerBounds = [
    filters.from,
    ...(filters.upcoming === true ? [now] : [])
  ].filter(Boolean);
  const scheduledAt = {
    ...(lowerBounds.length
      ? { gte: new Date(Math.max(...lowerBounds.map((date) => date.getTime()))) }
      : {}),
    ...(filters.to ? { lte: filters.to } : {}),
    ...(filters.upcoming === false ? { lt: now } : {})
  };
  const where = {
    teamId: { in: teamIds },
    ...(filters.projectId ? { projectId: filters.projectId } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(Object.keys(scheduledAt).length ? { scheduledAt } : {})
  };
  const [meetings, total] = await prisma.$transaction([
    prisma.meeting.findMany({
      where,
      orderBy: [{ scheduledAt: filters.upcoming === false ? 'desc' : 'asc' }, { id: 'asc' }],
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
      select: meetingWithRelationsSelect
    }),
    prisma.meeting.count({ where })
  ]);
  const items = meetings.map((meeting) => ({
    ...serializeMeeting(meeting),
    permissions: { role: teamRoles.get(meeting.teamId) }
  }));
  const meta = { page: filters.page, limit: filters.limit, total, totalPages: Math.ceil(total / filters.limit) };
  return { items, meta, meetings: items, pagination: meta };
}

export async function getMeetingAudioUrl(meetingId) {
  const meeting = await prisma.meeting.findUnique({
    where: { id: meetingId },
    select: { storagePath: true }
  });
  if (!meeting) throw new ApiError(404, 'Meeting not found');
  if (!meeting.storagePath) throw new ApiError(404, 'Meeting audio not found');
  return createSignedAudioUrl(meeting.storagePath);
}

export async function getMeeting(meetingId) {
  const meeting = await prisma.meeting.findUnique({
    where: { id: meetingId },
    select: meetingWithRelationsSelect
  });
  if (!meeting) {
    throw new ApiError(404, 'Meeting not found');
  }

  const signedUrl = meeting.storagePath ? await createSignedAudioUrl(meeting.storagePath) : null;
  return serializeMeeting(meeting, signedUrl);
}

export async function updateMeeting(meetingId, data, actorUserId) {
  try {
    const meeting = await prisma.$transaction(async (tx) => {
      const updated = await tx.meeting.update({
        where: { id: meetingId },
        data,
        select: meetingWithRelationsSelect
      });
      await recordActivity(
        {
          actorUserId,
          teamId: updated.teamId,
          action: 'meeting.updated',
          resourceType: 'meeting',
          resourceId: updated.id,
          summary: `Updated meeting "${updated.title}"`,
          metadata: { projectId: updated.projectId }
        },
        tx
      );
      return updated;
    });
    const signedUrl = meeting.storagePath ? await createSignedAudioUrl(meeting.storagePath) : null;
    return serializeMeeting(meeting, signedUrl);
  } catch (error) {
    mapMeetingError(error);
  }
}

export async function deleteMeeting(meetingId, actorUserId) {
  const meeting = await prisma.$transaction(async (tx) => {
    const existing = await tx.meeting.findUnique({
      where: { id: meetingId },
      select: { id: true, teamId: true, projectId: true, title: true, storagePath: true }
    });
    if (!existing) {
      throw new ApiError(404, 'Meeting not found');
    }
    await recordActivity(
      {
        actorUserId,
        teamId: existing.teamId,
        action: 'meeting.deleted',
        resourceType: 'meeting',
        resourceId: existing.id,
        summary: `Deleted meeting "${existing.title}"`,
        metadata: { projectId: existing.projectId }
      },
      tx
    );
    await tx.meeting.delete({ where: { id: meetingId } });
    return existing;
  });
  if (meeting.storagePath) {
    await deleteStoredAudio(meeting.storagePath);
  }
}

export async function addParticipants(meetingId, actorUserId, userIds) {
  try {
    return await prisma.$transaction(async (tx) => {
      const meeting = await tx.meeting.findUnique({
        where: { id: meetingId },
        select: { id: true, teamId: true }
      });
      if (!meeting) {
        throw new ApiError(404, 'Meeting not found');
      }

      const members = await tx.teamMember.findMany({
        where: { teamId: meeting.teamId, userId: { in: userIds } },
        select: { userId: true }
      });
      if (members.length !== userIds.length) {
        throw new ApiError(400, 'Every participant must be a member of the meeting project team');
      }

      await tx.meetingParticipant.createMany({
        data: userIds.map((userId) => ({ meetingId, userId }))
      });
      await recordActivity(
        {
          actorUserId,
          teamId: meeting.teamId,
          action: 'meeting.participants_added',
          resourceType: 'meeting',
          resourceId: meeting.id,
          summary: `Added ${userIds.length} meeting participant${userIds.length === 1 ? '' : 's'}`,
          metadata: { participantCount: userIds.length }
        },
        tx
      );

      return tx.meetingParticipant.findMany({
        where: { meetingId },
        orderBy: { createdAt: 'asc' },
        select: {
          user: { select: { id: true, name: true, email: true, avatarUrl: true } }
        }
      });
    }, serializableOptions);
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    mapMeetingError(error);
  }
}

export async function removeParticipant(meetingId, userId, actorUserId, teamId) {
  await prisma.$transaction(async (tx) => {
    const result = await tx.meetingParticipant.deleteMany({ where: { meetingId, userId } });
    if (result.count !== 1) {
      throw new ApiError(404, 'Meeting participant not found');
    }
    await recordActivity(
      {
        actorUserId,
        teamId,
        action: 'meeting.participant_removed',
        resourceType: 'meeting',
        resourceId: meetingId,
        summary: 'Removed a meeting participant'
      },
      tx
    );
  });
}

export async function uploadAudio(meetingId, file) {
  const existing = await prisma.meeting.findUnique({
    where: { id: meetingId },
    select: { storagePath: true }
  });
  if (!existing) {
    throw new ApiError(404, 'Meeting not found');
  }

  const upload = await uploadMeetingAudio(meetingId, file);
  let meeting;
  try {
    meeting = await prisma.meeting.update({
      where: { id: meetingId },
      data: {
        storagePath: upload.storagePath,
        audioUrl: upload.audioUrl,
        mimeType: upload.mimeType,
        size: upload.size,
        metadata: upload.metadata,
        processingStatus: 'PENDING'
      },
      select: meetingWithRelationsSelect
    });
  } catch (error) {
    try {
      await deleteStoredAudio(upload.storagePath);
    } catch (cleanupError) {
      console.error(`Uploaded audio cleanup failed (${cleanupError.name}).`);
    }
    mapMeetingError(error);
  }

  if (existing.storagePath) {
    await deleteStoredAudio(existing.storagePath);
  }

  const signedUrl = await createSignedAudioUrl(upload.storagePath);
  return serializeMeeting(meeting, signedUrl);
}

export async function meetingHistory(userId) {
  const meetings = await prisma.meeting.findMany({
    where: { team: { members: { some: { userId } } } },
    orderBy: [{ scheduledAt: 'desc' }, { id: 'asc' }],
    take: 100,
    select: meetingWithRelationsSelect
  });
  return meetings.map((meeting) => serializeMeeting(meeting));
}
