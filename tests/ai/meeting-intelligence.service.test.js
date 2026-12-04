import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    $transaction: vi.fn(),
    meeting: {
      findUnique: vi.fn(),
      updateMany: vi.fn()
    },
    transcript: {
      findFirst: vi.fn(),
      aggregate: vi.fn(),
      create: vi.fn()
    },
    meetingSummary: {
      aggregate: vi.fn(),
      create: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn()
    },
    teamMember: { findMany: vi.fn() },
    meetingParticipant: {
      findMany: vi.fn()
    },
    actionItem: {
      count: vi.fn()
    }
  }
}));

vi.mock('../../src/services/storage.service.js', () => ({
  createSignedAudioUrl: vi.fn()
}));

vi.mock('../../src/services/notification.service.js', () => ({
  createNotification: vi.fn()
}));

vi.mock('../../src/integrations/ai-meeting.client.js', () => ({
  transcribeAudio: vi.fn(),
  summarizeTranscript: vi.fn()
}));

const { prisma } = await import('../../src/config/database.js');
const { createSignedAudioUrl } = await import('../../src/services/storage.service.js');
const { createNotification } = await import('../../src/services/notification.service.js');
const { transcribeAudio, summarizeTranscript } =
  await import('../../src/integrations/ai-meeting.client.js');
const { summarizeMeeting, transcribeMeeting, listRecentSummaries } =
  await import('../../src/modules/ai/meeting-intelligence/meeting-intelligence.service.js');

function createTransaction() {
  return {
    transcript: {
      aggregate: vi.fn().mockResolvedValue({ _max: { version: 1 } }),
      create: vi.fn().mockResolvedValue({
        id: 'transcript-2',
        meetingId: 'meeting-id',
        version: 2,
        content: 'AI transcript text',
        language: 'en'
      })
    },
    meeting: {
      findUnique: vi.fn().mockResolvedValue({ metadata: { extension: '.wav' } }),
      update: vi.fn().mockResolvedValue({})
    },
    meetingSummary: {
      aggregate: vi.fn().mockResolvedValue({ _max: { version: 0 } }),
      create: vi.fn().mockResolvedValue({
        id: 'summary-id',
        meetingId: 'meeting-id',
        version: 1,
        content: 'AI summary',
        keyPoints: { keyPoints: ['A point'], decisions: ['A decision'] }
      })
    },
    meetingParticipant: {
      findMany: vi.fn().mockResolvedValue([{ userId: 'participant-id' }])
    },
    notification: { create: vi.fn().mockResolvedValue({ id: 'notification-id' }) }
  };
}

describe('meeting intelligence service', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('transcribes audio into a new versioned transcript and marks processing complete', async () => {
    const tx = createTransaction();
    prisma.meeting.findUnique.mockResolvedValue({
      id: 'meeting-id',
      teamId: 'team-id',
      createdById: 'creator-id',
      storagePath: 'meetings/meeting-id/audio.wav',
      mimeType: 'audio/wav',
      processingStatus: 'PENDING',
      metadata: null
    });
    prisma.transcript.findFirst.mockResolvedValue(null);
    prisma.meeting.updateMany.mockResolvedValue({ count: 1 });
    createSignedAudioUrl.mockResolvedValue('https://storage.example/signed');
    transcribeAudio.mockResolvedValue({ transcript: 'AI transcript text', language: 'en' });
    prisma.$transaction.mockImplementation((operation) => operation(tx));

    const transcript = await transcribeMeeting('meeting-id');

    expect(transcript.version).toBe(2);
    expect(transcribeAudio).toHaveBeenCalledWith(
      expect.objectContaining({ audioUrl: 'https://storage.example/signed' }),
      expect.stringContaining('transcribe:')
    );
    expect(tx.meeting.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ processingStatus: 'COMPLETED' }) })
    );
  });

  it('saves a separate summary and notifies the creator and participants', async () => {
    const tx = createTransaction();
    prisma.meeting.findUnique
      .mockResolvedValueOnce({
        id: 'meeting-id',
        teamId: 'team-id',
        createdById: 'creator-id',
        storagePath: 'meetings/meeting-id/audio.wav',
        mimeType: 'audio/wav',
        processingStatus: 'PENDING',
        metadata: null
      })
      .mockResolvedValueOnce({
        id: 'meeting-id',
        teamId: 'team-id',
        createdById: 'creator-id',
        processingStatus: 'PROCESSING',
        metadata: null
      });

    prisma.transcript.findFirst.mockResolvedValue({
      id: 'transcript-id',
      meetingId: 'meeting-id',
      version: 1,
      content: 'Discussion transcript',
      language: 'en',
      processingStatus: 'COMPLETED'
    });
    prisma.meeting.updateMany.mockResolvedValue({ count: 1 });
    summarizeTranscript.mockResolvedValue({
      summary: 'AI summary',
      keyPoints: ['A point'],
      decisions: ['A decision']
    });
    prisma.$transaction.mockImplementation((operation) => operation(tx));

    const summary = await summarizeMeeting('meeting-id');

    expect(summary.version).toBe(1);
    expect(tx.meetingSummary.create.mock.calls[0][0].data.keyPoints).toMatchObject({
      transcriptVersion: 1,
      decisions: ['A decision']
    });
    expect(createNotification).toHaveBeenCalledTimes(2);
    expect(tx.meeting.update).toHaveBeenCalled();
  });

  it('paginates summaries only from teams the user belongs to', async () => {
    prisma.teamMember.findMany.mockResolvedValue([{ teamId: 'team-id' }]);
    prisma.meetingSummary.findMany.mockResolvedValue([{ id: 'summary-id' }]);
    prisma.meetingSummary.count.mockResolvedValue(3);
    prisma.$transaction.mockImplementation((queries) => Promise.all(queries));

    const result = await listRecentSummaries('user-id', {
      teamId: 'team-id',
      page: 2,
      limit: 1
    });

    expect(prisma.meetingSummary.findMany.mock.calls[0][0]).toMatchObject({
      skip: 1,
      take: 1,
      where: { meeting: { teamId: { in: ['team-id'] } } }
    });
    expect(result.meta).toEqual({ page: 2, limit: 1, total: 3, totalPages: 3 });
  });

  it('rejects concurrent duplicate AI processing before calling the adapter', async () => {
    prisma.meeting.findUnique.mockResolvedValue({
      id: 'meeting-id',
      teamId: 'team-id',
      createdById: 'creator-id',
      storagePath: 'meetings/meeting-id/audio.wav',
      mimeType: 'audio/wav',
      processingStatus: 'PENDING',
      metadata: null
    });
    prisma.transcript.findFirst.mockResolvedValue(null);
    prisma.meeting.updateMany.mockResolvedValue({ count: 0 });

    await expect(transcribeMeeting('meeting-id')).rejects.toMatchObject({ statusCode: 409 });
    expect(transcribeAudio).not.toHaveBeenCalled();
  });

  it('marks processing failed when the AI provider fails', async () => {
    prisma.meeting.findUnique.mockResolvedValue({
      id: 'meeting-id',
      teamId: 'team-id',
      createdById: 'creator-id',
      storagePath: 'meetings/meeting-id/audio.wav',
      mimeType: 'audio/wav',
      processingStatus: 'PENDING',
      metadata: null
    });
    prisma.transcript.findFirst.mockResolvedValue(null);
    prisma.meeting.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 });
    createSignedAudioUrl.mockResolvedValue('https://storage.example/signed');
    transcribeAudio.mockRejectedValue(new Error('provider credentials must not leak'));

    await expect(transcribeMeeting('meeting-id')).rejects.toThrow('provider credentials must not leak');
    expect(prisma.meeting.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'meeting-id', processingStatus: 'PROCESSING' },
      data: { processingStatus: 'FAILED' }
    });
  });
});
