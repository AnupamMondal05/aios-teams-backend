import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { requireProjectMember } from '../../middleware/team-authorization.js';
import {
  requireMeetingEditor,
  requireMeetingMember
} from '../../middleware/meeting-authorization.js';
import { uploadAudio } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import * as meetingsController from './meetings.controller.js';
import {
  createMeetingSchema,
  meetingParticipantParamsSchema,
  meetingParamsSchema,
  meetingListQuerySchema,
  participantsSchema,
  projectMeetingParamsSchema,
  transcriptSchema,
  updateMeetingSchema
} from './meetings.validation.js';

export const meetingsRouter = Router();

meetingsRouter.get('/meetings/history', authenticate, meetingsController.history);
meetingsRouter.get(
  '/meetings',
  authenticate,
  validate(meetingListQuerySchema, 'query'),
  meetingsController.listMeetings
);
meetingsRouter.get(
  '/projects/:projectId/meetings',
  authenticate,
  validate(projectMeetingParamsSchema, 'params'),
  requireProjectMember,
  meetingsController.listProjectMeetings
);
meetingsRouter.post(
  '/projects/:projectId/meetings',
  authenticate,
  validate(projectMeetingParamsSchema, 'params'),
  requireProjectMember,
  validate(createMeetingSchema),
  meetingsController.createMeeting
);
meetingsRouter.use(
  '/meetings/:meetingId',
  authenticate,
  validate(meetingParamsSchema, 'params'),
  requireMeetingMember
);
meetingsRouter.get('/meetings/:meetingId', meetingsController.getMeeting);
meetingsRouter.get('/meetings/:meetingId/audio-url', meetingsController.getAudioUrl);
meetingsRouter.patch(
  '/meetings/:meetingId',
  requireMeetingEditor(),
  validate(updateMeetingSchema),
  meetingsController.updateMeeting
);
meetingsRouter.delete('/meetings/:meetingId', requireMeetingEditor(), meetingsController.deleteMeeting);
meetingsRouter.post(
  '/meetings/:meetingId/participants',
  requireMeetingEditor(),
  validate(participantsSchema),
  meetingsController.addParticipants
);
meetingsRouter.delete(
  '/meetings/:meetingId/participants/:userId',
  requireMeetingEditor(),
  validate(meetingParticipantParamsSchema, 'params'),
  meetingsController.removeParticipant
);
meetingsRouter.post(
  '/meetings/:meetingId/audio',
  requireMeetingEditor(),
  uploadAudio,
  meetingsController.uploadAudio
);
meetingsRouter.post(
  '/meetings/:meetingId/transcripts',
  requireMeetingEditor(),
  validate(transcriptSchema),
  meetingsController.createTranscript
);
meetingsRouter.get('/meetings/:meetingId/transcripts', meetingsController.listTranscripts);
