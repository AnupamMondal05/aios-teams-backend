import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config/database.js', () => ({
  prisma: {
    $transaction: vi.fn(),
    meeting: {
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn()
    },
    teamMember: {
      findUnique: vi.fn(),
      findMany: vi.fn()
    },
    project: {
      findFirst: vi.fn()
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
const { createMeeting, addParticipants, getMeeting, listMeetings, getMeetingAudioUrl } =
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

  it('filters meetings by team, project, date, and upcoming state with pagination', async () => {
    prisma.teamMember.findMany.mockResolvedValue([{ teamId: 'team-id' }]);
    prisma.project.findFirst.mockResolvedValue({ id: 'project-id' });
    prisma.meeting.findMany.mockResolvedValue([{
      id: 'meeting-id',
      size: null,
      participants: []
    }]);
    prisma.meeting.count.mockResolvedValue(1);
    prisma.$transaction.mockImplementation((queries) => Promise.all(queries));

    const result = await listMeetings('user-id', {
      teamId: 'team-id',
      projectId: 'project-id',
      status: 'SCHEDULED',
      from: new Date('2030-01-01T00:00:00.000Z'),
      upcoming: true,
      page: 1,
      limit: 10
    });

    const query = prisma.meeting.findMany.mock.calls[0][0];
    expect(query.where.teamId.in).toEqual(['team-id']);
    expect(query.where.projectId).toBe('project-id');
    expect(query.where.status).toBe('SCHEDULED');
    expect(query.where.scheduledAt.gte).toBeInstanceOf(Date);
    expect(result.meta).toMatchObject({ page: 1, limit: 10, total: 1 });
  });

  it('returns a short-lived URL for stored meeting audio', async () => {
    prisma.meeting.findUnique.mockResolvedValue({ storagePath: 'meetings/meeting-id/audio.wav' });
    storage.createSignedAudioUrl.mockResolvedValue('https://storage.example/signed');

    await expect(getMeetingAudioUrl('meeting-id')).resolves.toBe('https://storage.example/signed');
    expect(storage.createSignedAudioUrl).toHaveBeenCalledWith('meetings/meeting-id/audio.wav');
  });
});
