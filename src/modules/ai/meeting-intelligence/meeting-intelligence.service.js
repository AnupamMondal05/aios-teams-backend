import { Prisma } from '@prisma/client';
import { prisma } from '../../../config/database.js';
import { ApiError } from '../../../utils/ApiError.js';
import { createNotification } from '../../../services/notification.service.js';
import { createSignedAudioUrl } from '../../../services/storage.service.js';
import { transcribeAudio, summarizeTranscript } from '../../../integrations/ai-meeting.client.js';
import {
  parseSummaryResponse,
  parseTranscriptionResponse
} from './meeting-intelligence.validation.js';
import { getLatestTranscript } from '../../transcripts/transcripts.service.js';

const serializableOptions = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable };

export function getAiMetadata(metadata) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return {};
  }
  const ai = metadata.ai;
  return ai && typeof ai === 'object' && !Array.isArray(ai) ? ai : {};
}

export async function loadMeeting(meetingId) {
  const meeting = await prisma.meeting.findUnique({
    where: { id: meetingId },
    select: {
      id: true,
      teamId: true,
      projectId: true,
      createdById: true,
      storagePath: true,
      mimeType: true,
      processingStatus: true,
      metadata: true
    }
  });
  if (!meeting) {
    throw new ApiError(404, 'Meeting not found');
  }
  return meeting;
}

async function claimMeeting(meetingId) {
  const claimed = await prisma.meeting.updateMany({
    where: { id: meetingId, processingStatus: { not: 'PROCESSING' } },
    data: { processingStatus: 'PROCESSING' }
  });
  if (claimed.count !== 1) {
    throw new ApiError(409, 'Meeting AI processing is already in progress');
  }
}

async function failMeeting(meetingId) {
  await prisma.meeting.updateMany({
    where: { id: meetingId, processingStatus: 'PROCESSING' },
    data: { processingStatus: 'FAILED' }
  });
}

export async function withMeetingProcessing(meetingId, work) {
  await claimMeeting(meetingId);
  try {
    return await work();
  } catch (error) {
    try {
      await failMeeting(meetingId);
    } catch (statusError) {
      console.error(`Unable to mark AI processing failed (${statusError.name}).`);
    }
    throw error;
  }
}

export async function persistAiMetadata(tx, meetingId, updates) {
  const meeting = await tx.meeting.findUnique({
    where: { id: meetingId },
    select: { metadata: true }
  });
  const metadata =
    meeting?.metadata && typeof meeting.metadata === 'object' && !Array.isArray(meeting.metadata)
      ? meeting.metadata
      : {};
  await tx.meeting.update({
    where: { id: meetingId },
    data: {
      processingStatus: 'COMPLETED',
      metadata: {
        ...metadata,
        ai: { ...getAiMetadata(metadata), ...updates }
      }
    }
  });
}

export async function transcribeMeeting(meetingId) {
  const meeting = await loadMeeting(meetingId);
  if (!meeting.storagePath) {
    throw new ApiError(400, 'Upload meeting audio before requesting transcription');
  }

  const transcripts = await getLatestTranscript(meetingId);
  const aiMetadata = getAiMetadata(meeting.metadata);
  if (
    meeting.processingStatus === 'COMPLETED' &&
    transcripts &&
    aiMetadata.transcriptionAudioPath === meeting.storagePath
  ) {
    return transcripts;
  }

  return withMeetingProcessing(meetingId, async () => {
    const audioUrl = await createSignedAudioUrl(meeting.storagePath);
    const response = parseTranscriptionResponse(
      await transcribeAudio(
        { meetingId, audioUrl, mimeType: meeting.mimeType },
        `meeting:${meetingId}:transcribe:${meeting.storagePath}`
      )
    );

    return prisma.$transaction(async (tx) => {
      const latest = await tx.transcript.aggregate({
        where: { meetingId },
        _max: { version: true }
      });
      const transcript = await tx.transcript.create({
        data: {
          meetingId,
          version: (latest._max.version ?? 0) + 1,
          content: response.transcript,
          language: response.language,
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
      await persistAiMetadata(tx, meetingId, { transcriptionAudioPath: meeting.storagePath });
      return transcript;
    }, serializableOptions);
  });
}

async function ensureLatestTranscript(meetingId) {
  const transcript = await getLatestTranscript(meetingId);
  if (!transcript) {
    throw new ApiError(400, 'Submit or transcribe a meeting transcript first');
  }
  return transcript;
}

export async function summarizeMeeting(meetingId) {
  const transcript = await ensureLatestTranscript(meetingId);
  const meeting = await loadMeeting(meetingId);
  const aiMetadata = getAiMetadata(meeting.metadata);
  if (
    meeting.processingStatus === 'COMPLETED' &&
    aiMetadata.summaryTranscriptVersion === transcript.version
  ) {
    return prisma.meetingSummary.findFirst({
      where: { meetingId, version: aiMetadata.summaryVersion },
      orderBy: { version: 'desc' }
    });
  }

  return withMeetingProcessing(meetingId, async () => {
    const response = parseSummaryResponse(
      await summarizeTranscript(
        { meetingId, transcript: transcript.content, language: transcript.language },
        `meeting:${meetingId}:summarize:${transcript.version}`
      )
    );

    return prisma.$transaction(async (tx) => {
      const latest = await tx.meetingSummary.aggregate({
        where: { meetingId },
        _max: { version: true }
      });
      const summary = await tx.meetingSummary.create({
        data: {
          meetingId,
          version: (latest._max.version ?? 0) + 1,
          content: response.summary,
          keyPoints: {
            keyPoints: response.keyPoints,
            decisions: response.decisions,
            transcriptVersion: transcript.version
          },
          processingStatus: 'COMPLETED'
        },
        select: {
          id: true,
          meetingId: true,
          version: true,
          content: true,
          keyPoints: true,
          processingStatus: true,
          createdAt: true,
          updatedAt: true
        }
      });
      const participants = await tx.meetingParticipant.findMany({
        where: { meetingId },
        select: { userId: true }
      });
      const recipientIds = new Set([meeting.createdById, ...participants.map(({ userId }) => userId)]);
      for (const userId of recipientIds) {
        await createNotification(
          {
            userId,
            type: 'MEETING_SUMMARY_READY',
            title: 'Meeting summary is ready',
            message: 'A new summary is ready for your meeting.',
            data: { meetingId, summaryId: summary.id }
          },
          tx
        );
      }
      await persistAiMetadata(tx, meetingId, {
        summaryTranscriptVersion: transcript.version,
        summaryVersion: summary.version
      });
      return summary;
    }, serializableOptions);
  });
}

export async function getMeetingSummary(meetingId) {
  const summary = await prisma.meetingSummary.findFirst({
    where: { meetingId },
    orderBy: { version: 'desc' },
    select: {
      id: true,
      meetingId: true,
      version: true,
      content: true,
      keyPoints: true,
      processingStatus: true,
      createdAt: true,
      updatedAt: true
    }
  });
  if (!summary) {
    throw new ApiError(404, 'Meeting summary not found');
  }
  return summary;
}

export async function listRecentSummaries(userId, { teamId, page, limit }) {
  const memberships = await prisma.teamMember.findMany({
    where: { userId, ...(teamId ? { teamId } : {}) },
    select: { teamId: true }
  });
  const teamIds = memberships.map(({ teamId: memberTeamId }) => memberTeamId);
  if (teamId && teamIds.length === 0) throw new ApiError(404, 'Team not found');
  const where = { meeting: { teamId: { in: teamIds } } };
  const [items, total] = await prisma.$transaction([
    prisma.meetingSummary.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        meetingId: true,
        version: true,
        content: true,
        keyPoints: true,
        processingStatus: true,
        createdAt: true,
        meeting: {
          select: {
            title: true,
            teamId: true,
            project: { select: { id: true, name: true } }
          }
        }
      }
    }),
    prisma.meetingSummary.count({ where })
  ]);
  const meta = { page, limit, total, totalPages: Math.ceil(total / limit) };
  return { items, meta, pagination: meta };
}

export async function getMeetingAiStatus(meetingId) {
  const [meeting, transcript, summary, actionItemCount] = await Promise.all([
    prisma.meeting.findUnique({
      where: { id: meetingId },
      select: { processingStatus: true }
    }),
    prisma.transcript.findFirst({
      where: { meetingId },
      orderBy: { version: 'desc' },
      select: { version: true, processingStatus: true }
    }),
    prisma.meetingSummary.findFirst({
      where: { meetingId },
      orderBy: { version: 'desc' },
      select: { version: true, processingStatus: true }
    }),
    prisma.actionItem.count({ where: { meetingId } })
  ]);
  if (!meeting) {
    throw new ApiError(404, 'Meeting not found');
  }
  return {
    processingStatus: meeting.processingStatus,
    latestTranscript: transcript,
    latestSummary: summary,
    actionItemCount
  };
}

export async function resetProcessingStatus(meetingId, tx = prisma) {
  await tx.meeting.update({
    where: { id: meetingId },
    data: { processingStatus: 'PENDING' }
  });
}
