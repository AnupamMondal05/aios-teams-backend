import { describe, expect, it, vi } from 'vitest';
import { requireMeetingEditor, requireMeetingManager } from '../../src/middleware/meeting-authorization.js';

describe('meeting authorization middleware', () => {
  it('only lets admins and managers manage action items', () => {
    const next = vi.fn();

    requireMeetingManager()(
      { teamMembership: { role: 'MEMBER' } },
      {},
      next
    );

    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 403 });
  });

  it('allows the meeting creator to edit their meeting', () => {
    const next = vi.fn();

    requireMeetingEditor()(
      {
        auth: { userId: 'creator-id' },
        teamMembership: { role: 'MEMBER' },
        meeting: { createdById: 'creator-id' }
      },
      {},
      next
    );

    expect(next).toHaveBeenCalledWith();
  });
});
