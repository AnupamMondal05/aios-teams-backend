import { describe, expect, it } from 'vitest';
import { createTaskSchema, taskListQuerySchema } from '../../src/modules/tasks/tasks.validation.js';

describe('task request validation', () => {
  it('parses ISO due dates and applies safe task-list defaults', () => {
    const task = createTaskSchema.parse({
      title: '  Ship feature  ',
      dueDate: '2026-11-25T10:00:00.000Z'
    });
    const filters = taskListQuerySchema.parse({});

    expect(task.title).toBe('Ship feature');
    expect(task.dueDate).toBeInstanceOf(Date);
    expect(filters).toMatchObject({
      page: 1,
      limit: 20,
      upcomingDays: 7,
      sortBy: 'createdAt',
      sortOrder: 'desc'
    });
  });

  it('rejects client-controlled project and team ownership fields', () => {
    const result = createTaskSchema.safeParse({
      title: 'Forged task',
      projectId: '00000000-0000-4000-8000-000000000001',
      teamId: '00000000-0000-4000-8000-000000000002',
      createdById: '00000000-0000-4000-8000-000000000003'
    });

    expect(result.success).toBe(false);
  });

  it('rejects contradictory pending and completed filters', () => {
    const result = taskListQuerySchema.safeParse({ pending: 'true', completed: 'true' });

    expect(result.success).toBe(false);
  });
});
