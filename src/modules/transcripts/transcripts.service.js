import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordActivity } from '../../services/audit.service.js';

export async function createTranscript(meetingId, actorUserId, { content, language }) {
  try {
    return await prisma.$transaction(async (tx) => {
      const meeting = await tx.meeting.findUnique({
        where: { id: meetingId },
        select: { id: true, teamId: true, projectId: true }
      });
      if (!meeting) {
        throw new ApiError(404, 'Meeting not found');
      }

      const latest = await tx.transcript.aggregate({
        where: { meetingId },
        _max: { version: true }
      });
      const transcript = await tx.transcript.create({
        data: {
          meetingId,
          content,
          language,
          version: (latest._max.version ?? 0) + 1,
          processingStatus: 'COMPLETED'
        },
        select: {
          id: true,
          meetingId: true,
          version: true,
          content: true,
          language: true,
          processingStatus: true,
          createdAt: true,
          updatedAt: true
        }
      });
      await tx.meeting.update({
        where: { id: meetingId },
        data: { processingStatus: 'PENDING' }
      });
      await recordActivity(
        {
          actorUserId,
          teamId: meeting.teamId,
          action: 'transcript.created',
          resourceType: 'meeting',
          resourceId: meetingId,
          summary: `Submitted transcript version ${transcript.version}`,
          metadata: { projectId: meeting.projectId, transcriptVersion: transcript.version }
        },
        tx
      );
      return transcript;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (error?.code === 'P2034' || error?.code === 'P2002') {
      throw new ApiError(409, 'Transcript changed concurrently; retry the request');
    }
    throw error;
  }
}

export async function listTranscripts(meetingId) {
  const transcripts = await prisma.transcript.findMany({
    where: { meetingId },
    orderBy: [{ version: 'desc' }],
    take: 100,
    select: {
      id: true,
      meetingId: true,
      version: true,
      content: true,
      language: true,
      processingStatus: true,
      createdAt: true,
      updatedAt: true
    }
  });
  return transcripts.map((transcript, index) => ({ ...transcript, isLatest: index === 0 }));
}

export async function getLatestTranscript(meetingId, db = prisma) {
  return db.transcript.findFirst({
    where: { meetingId },
    orderBy: { version: 'desc' },
    select: {
      id: true,
      meetingId: true,
      version: true,
      content: true,
      language: true,
      processingStatus: true
    }
  });
}
