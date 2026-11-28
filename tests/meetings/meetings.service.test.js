import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    $transaction: vi.fn(),
    meeting: {
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      findMany: vi.fn()
    },
    teamMember: {
      findUnique: vi.fn()
    },
    meetingParticipant: {
      createMany: vi.fn(),
      findMany: vi.fn(),
      deleteMany: vi.fn()
    }
  }
}));

vi.mock('../../src/services/storage.service.js', () => ({
  createSignedAudioUrl: vi.fn(),
  deleteStoredAudio: vi.fn(),
  uploadMeetingAudio: vi.fn()
}));
vi.mock('../../src/services/audit.service.js', () => ({
  recordActivity: vi.fn()
}));

const { prisma } = await import('../../src/config/database.js');
const storage = await import('../../src/services/storage.service.js');
const { createMeeting, addParticipants, getMeeting } =
  await import('../../src/modules/meetings/meetings.service.js');

describe('meetings service', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('derives team and creator from the project and actor', async () => {
    const tx = {
      project: {
        findUnique: vi.fn().mockResolvedValue({ id: 'project-id', teamId: 'team-id' })
      },
      teamMember: { findUnique: vi.fn().mockResolvedValue({ id: 'membership-id' }) },
      meeting: {
        create: vi.fn().mockResolvedValue({
          id: 'meeting-id',
          teamId: 'team-id',
          projectId: 'project-id',
          createdById: 'actor-id',
          size: null,
          participants: []
        })
      }
    };
    prisma.$transaction.mockImplementation((operation) => operation(tx));

    const result = await createMeeting('project-id', 'actor-id', {
      title: 'Planning',
      scheduledAt: new Date()
    });

    expect(result).toMatchObject({
      teamId: 'team-id',
      projectId: 'project-id',
      createdById: 'actor-id'
    });
    expect(tx.meeting.create.mock.calls[0][0].data).toMatchObject({
      teamId: 'team-id',
      projectId: 'project-id',
      createdById: 'actor-id'
    });
  });

  it('rejects participants who are not members of the project team', async () => {
    const tx = {
      meeting: {
        findUnique: vi.fn().mockResolvedValue({ id: 'meeting-id', teamId: 'team-id' })
      },
      teamMember: { findMany: vi.fn().mockResolvedValue([]) },
      meetingParticipant: { createMany: vi.fn() }
    };
    prisma.$transaction.mockImplementation((operation) => operation(tx));

    await expect(addParticipants('meeting-id', 'actor-id', ['outsider-id'])).rejects.toMatchObject({
      statusCode: 400
    });
    expect(tx.meetingParticipant.createMany).not.toHaveBeenCalled();
  });

  it('returns a signed URL rather than persisting a public audio URL', async () => {
    prisma.meeting.findUnique.mockResolvedValue({
      id: 'meeting-id',
      storagePath: 'meetings/meeting-id/audio.wav',
      audioUrl: null,
      size: BigInt(123),
      participants: []
    });
    storage.createSignedAudioUrl.mockResolvedValue('https://storage.example/signed');

    const meeting = await getMeeting('meeting-id');

    expect(meeting.audioUrl).toBe('https://storage.example/signed');
    expect(meeting.size).toBe(123);
    expect(storage.createSignedAudioUrl).toHaveBeenCalledWith('meetings/meeting-id/audio.wav');
  });
});
