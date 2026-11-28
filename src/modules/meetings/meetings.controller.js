import { ApiResponse } from '../../utils/ApiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as meetingsService from './meetings.service.js';
import * as transcriptsService from '../transcripts/transcripts.service.js';

export const createMeeting = asyncHandler(async (req, res) => {
  const meeting = await meetingsService.createMeeting(
    req.projectId,
    req.auth.userId,
    req.validated.body
  );
  res.status(201).json(new ApiResponse('Meeting created successfully', { meeting }));
});

export const listProjectMeetings = asyncHandler(async (req, res) => {
  const meetings = await meetingsService.listProjectMeetings(req.projectId);
  res.status(200).json(new ApiResponse('Project meetings retrieved', { meetings }));
});

export const getMeeting = asyncHandler(async (req, res) => {
  const meeting = await meetingsService.getMeeting(req.meeting.id);
  res.status(200).json(new ApiResponse('Meeting retrieved', { meeting }));
});

export const updateMeeting = asyncHandler(async (req, res) => {
  const meeting = await meetingsService.updateMeeting(
    req.meeting.id,
    req.validated.body,
    req.auth.userId
  );
  res.status(200).json(new ApiResponse('Meeting updated successfully', { meeting }));
});

export const deleteMeeting = asyncHandler(async (req, res) => {
  await meetingsService.deleteMeeting(req.meeting.id, req.auth.userId);
  res.status(200).json(new ApiResponse('Meeting deleted successfully'));
});

export const addParticipants = asyncHandler(async (req, res) => {
  const participants = await meetingsService.addParticipants(
    req.meeting.id,
    req.auth.userId,
    req.validated.body.userIds
  );
  res.status(201).json(
    new ApiResponse('Meeting participants added', {
      participants: participants.map(({ user }) => user)
    })
  );
});

export const removeParticipant = asyncHandler(async (req, res) => {
  await meetingsService.removeParticipant(
    req.meeting.id,
    req.validated.params.userId,
    req.auth.userId,
    req.teamId
  );
  res.status(200).json(new ApiResponse('Meeting participant removed'));
});

export const uploadAudio = asyncHandler(async (req, res) => {
  const meeting = await meetingsService.uploadAudio(req.meeting.id, req.file);
  res.status(200).json(new ApiResponse('Meeting audio uploaded', { meeting }));
});

export const createTranscript = asyncHandler(async (req, res) => {
  const transcript = await transcriptsService.createTranscript(
    req.meeting.id,
    req.auth.userId,
    req.validated.body
  );
  res.status(201).json(new ApiResponse('Transcript submitted successfully', { transcript }));
});

export const listTranscripts = asyncHandler(async (req, res) => {
  const transcripts = await transcriptsService.listTranscripts(req.meeting.id);
  res.status(200).json(new ApiResponse('Meeting transcripts retrieved', { transcripts }));
});

export const history = asyncHandler(async (req, res) => {
  const meetings = await meetingsService.meetingHistory(req.auth.userId);
  res.status(200).json(new ApiResponse('Meeting history retrieved', { meetings }));
});
