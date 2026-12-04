import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate.js';
import { requireMeetingMember } from '../../../middleware/meeting-authorization.js';
import { validate } from '../../../middleware/validate.js';
import * as controller from './meeting-intelligence.controller.js';
import { meetingParamsSchema } from '../../meetings/meetings.validation.js';
import { summariesQuerySchema } from './meeting-intelligence.validation.js';

export const meetingIntelligenceRouter = Router();

meetingIntelligenceRouter.get(
  '/summaries',
  authenticate,
  validate(summariesQuerySchema, 'query'),
  controller.listSummaries
);
meetingIntelligenceRouter.post(
  '/meetings/:meetingId/ai/transcribe',
  authenticate,
  validate(meetingParamsSchema, 'params'),
  requireMeetingMember,
  controller.transcribe
);
meetingIntelligenceRouter.post(
  '/meetings/:meetingId/ai/summarize',
  authenticate,
  validate(meetingParamsSchema, 'params'),
  requireMeetingMember,
  controller.summarize
);
meetingIntelligenceRouter.post(
  '/meetings/:meetingId/ai/extract-actions',
  authenticate,
  validate(meetingParamsSchema, 'params'),
  requireMeetingMember,
  controller.extractActions
);
meetingIntelligenceRouter.get(
  '/meetings/:meetingId/ai/status',
  authenticate,
  validate(meetingParamsSchema, 'params'),
  requireMeetingMember,
  controller.status
);
meetingIntelligenceRouter.get(
  '/meetings/:meetingId/summary',
  authenticate,
  validate(meetingParamsSchema, 'params'),
  requireMeetingMember,
  controller.getSummary
);
meetingIntelligenceRouter.get(
  '/meetings/:meetingId/action-items',
  authenticate,
  validate(meetingParamsSchema, 'params'),
  requireMeetingMember,
  controller.listActionItems
);
