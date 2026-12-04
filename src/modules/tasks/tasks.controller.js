import { ApiResponse } from '../../utils/ApiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as tasksService from './tasks.service.js';

export const createTask = asyncHandler(async (req, res) => {
  const task = await tasksService.createTask({
    projectId: req.projectId,
    userId: req.auth.userId,
    data: req.validated.body
  });
  res.status(201).json(new ApiResponse('Task created successfully', {
    task,
    permissions: { role: req.teamMembership.role }
  }));
});

export const listProjectTasks = asyncHandler(async (req, res) => {
  const result = await tasksService.listTasks({
    userId: req.auth.userId,
    projectId: req.projectId,
    filters: req.validated.query
  });
  res.status(200).json(new ApiResponse('Project tasks retrieved', {
    ...result,
    permissions: { role: req.teamMembership.role }
  }));
});

export const listTasks = asyncHandler(async (req, res) => {
  const result = await tasksService.listTasks({
    userId: req.auth.userId,
    filters: req.validated.query
  });
  res.status(200).json(new ApiResponse('Tasks retrieved', result));
});

export const getTask = asyncHandler(async (req, res) => {
  const task = await tasksService.getTask(req.task.id, req.auth.userId);
  res.status(200).json(new ApiResponse('Task retrieved', {
    task,
    permissions: { role: req.teamMembership.role }
  }));
});

export const updateTask = asyncHandler(async (req, res) => {
  const task = await tasksService.updateTask(req.task.id, req.auth.userId, req.validated.body);
  res.status(200).json(new ApiResponse('Task updated successfully', {
    task,
    permissions: { role: req.teamMembership.role }
  }));
});

export const deleteTask = asyncHandler(async (req, res) => {
  await tasksService.deleteTask(req.task.id, req.auth.userId);
  res.status(200).json(new ApiResponse('Task deleted successfully'));
});

export const updateTaskStatus = asyncHandler(async (req, res) => {
  const task = await tasksService.updateTaskStatus(
    req.task.id,
    req.auth.userId,
    req.validated.body.status
  );
  res.status(200).json(new ApiResponse('Task status updated successfully', {
    task,
    permissions: { role: req.teamMembership.role }
  }));
});

export const updateTaskPosition = asyncHandler(async (req, res) => {
  const task = await tasksService.updateTaskPosition(
    req.task.id,
    req.auth.userId,
    req.validated.body.position,
    req.validated.body.status
  );
  res.status(200).json(new ApiResponse('Task position updated successfully', {
    task,
    permissions: { role: req.teamMembership.role }
  }));
});
