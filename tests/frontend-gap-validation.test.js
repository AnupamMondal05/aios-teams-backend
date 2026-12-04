import { describe, expect, it } from 'vitest';
import { notificationPreferencesSchema } from '../src/modules/users/users.validation.js';
import { searchQuerySchema } from '../src/modules/search/search.validation.js';
import { createProjectSchema, updateProjectSchema } from '../src/modules/projects/projects.validation.js';
import { taskListQuerySchema, updateTaskPositionSchema } from '../src/modules/tasks/tasks.validation.js';
import { meetingListQuerySchema } from '../src/modules/meetings/meetings.validation.js';
import { actionItemListQuerySchema, updateActionItemSchema } from '../src/modules/action-items/action-items.validation.js';
import { summariesQuerySchema } from '../src/modules/ai/meeting-intelligence/meeting-intelligence.validation.js';

const uuid = '00000000-0000-4000-8000-000000000001';

describe('frontend gap request validation', () => {
  it('requires the complete boolean preference shape and rejects unknown fields', () => {
    expect(notificationPreferencesSchema.safeParse({
      emailOnAssignment: true,
      emailOnDeadline: false,
      emailOnMeetingSummary: true,
      emailOnInvitation: false
    }).success).toBe(true);
    expect(notificationPreferencesSchema.safeParse({ emailOnAssignment: true }).success).toBe(false);
  });

  it('enforces a minimum search phrase and UUID team filter', () => {
    expect(searchQuerySchema.safeParse({ q: 'a' }).success).toBe(false);
    expect(searchQuerySchema.safeParse({ q: 'launch', teamId: uuid }).success).toBe(true);
  });

  it('accepts project lifecycle fields and validates supplied date ranges', () => {
    expect(createProjectSchema.safeParse({
      name: 'Launch',
      status: 'ON_HOLD',
      startDate: '2030-02-01T00:00:00.000Z',
      dueDate: '2030-01-01T00:00:00.000Z'
    }).success).toBe(false);
    expect(updateProjectSchema.safeParse({ description: 'Updated' }).success).toBe(true);
  });

  it('accepts the task list filters and Kanban move body', () => {
    expect(taskListQuerySchema.safeParse({
      teamId: uuid,
      projectId: uuid,
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      overdue: 'true',
      dueFrom: '2030-01-01T00:00:00.000Z',
      dueTo: '2030-02-01T00:00:00.000Z',
      sortBy: 'dueDate',
      sortOrder: 'asc'
    }).success).toBe(true);
    expect(updateTaskPositionSchema.safeParse({ status: 'COMPLETED', position: 0 }).success).toBe(true);
    expect(updateTaskPositionSchema.safeParse({ status: 'COMPLETED' }).success).toBe(false);
  });

  it('validates meetings, action item filters/edits, and summaries pagination', () => {
    expect(meetingListQuerySchema.safeParse({
      teamId: uuid,
      projectId: uuid,
      status: 'SCHEDULED',
      from: '2030-01-01T00:00:00.000Z',
      to: '2030-02-01T00:00:00.000Z',
      upcoming: 'true',
      page: '2',
      limit: '10'
    }).success).toBe(true);
    expect(actionItemListQuerySchema.safeParse({ meetingId: uuid, status: 'PENDING' }).success).toBe(true);
    expect(updateActionItemSchema.safeParse({ title: 'Follow up', priority: 'HIGH' }).success).toBe(true);
    expect(updateActionItemSchema.safeParse({ unknown: 'value' }).success).toBe(false);
    expect(summariesQuerySchema.parse({ teamId: uuid }).page).toBe(1);
  });
});
