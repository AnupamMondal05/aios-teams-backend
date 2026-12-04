import { ApiResponse } from '../../../utils/ApiResponse.js';
import { asyncHandler } from '../../../utils/asyncHandler.js';
import * as meetingAiService from './meeting-intelligence.service.js';
import { extractMeetingActions, listMeetingActionItems } from '../workflow-intelligence/workflow-intelligence.service.js';

export const transcribe = asyncHandler(async (req, res) => {
  const transcript = await meetingAiService.transcribeMeeting(req.meeting.id);
  res.status(200).json(new ApiResponse('Meeting transcription completed', { transcript }));
});

export const summarize = asyncHandler(async (req, res) => {
  const summary = await meetingAiService.summarizeMeeting(req.meeting.id);
  res.status(200).json(new ApiResponse('Meeting summary generated', { summary }));
});

export const extractActions = asyncHandler(async (req, res) => {
  const actionItems = await extractMeetingActions(req.meeting.id);
  res.status(200).json(new ApiResponse('Meeting action items extracted', { actionItems }));
});

export const status = asyncHandler(async (req, res) => {
  const status = await meetingAiService.getMeetingAiStatus(req.meeting.id);
  res.status(200).json(new ApiResponse('Meeting AI status retrieved', { status }));
});

export const getSummary = asyncHandler(async (req, res) => {
  const summary = await meetingAiService.getMeetingSummary(req.meeting.id);
  res.status(200).json(new ApiResponse('Meeting summary retrieved', { summary }));
});

export const listActionItems = asyncHandler(async (req, res) => {
  const actionItems = await listMeetingActionItems(req.meeting.id);
  res.status(200).json(new ApiResponse('Meeting action items retrieved', { actionItems }));
});

export const listSummaries = asyncHandler(async (req, res) => {
  const result = await meetingAiService.listRecentSummaries(
    req.auth.userId,
    req.validated.query
  );
  res.status(200).json(new ApiResponse('Recent summaries retrieved', result));
});
