import { ApiResponse } from '../../utils/ApiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as workflowService from '../ai/workflow-intelligence/workflow-intelligence.service.js';

export const approve = asyncHandler(async (req, res) => {
  const actionItem = await workflowService.approveActionItem(req.actionItem.id);
  res.status(200).json(new ApiResponse('Action item approved', { actionItem }));
});

export const reject = asyncHandler(async (req, res) => {
  const actionItem = await workflowService.rejectActionItem(req.actionItem.id);
  res.status(200).json(new ApiResponse('Action item rejected', { actionItem }));
});

export const convertToTask = asyncHandler(async (req, res) => {
  const task = await workflowService.convertActionItemToTask(
    req.actionItem.id,
    req.auth.userId
  );
  res.status(201).json(new ApiResponse('Approved action item converted to task', { task }));
});

export const list = asyncHandler(async (req, res) => {
  const result = await workflowService.listActionItems(
    req.auth.userId,
    req.validated.query
  );
  res.status(200).json(new ApiResponse('Action items retrieved', result));
});

export const update = asyncHandler(async (req, res) => {
  const actionItem = await workflowService.updatePendingActionItem(
    req.actionItem.id,
    req.validated.body
  );
  res.status(200).json(new ApiResponse('Action item updated', {
    actionItem,
    permissions: { role: req.teamMembership.role }
  }));
});
