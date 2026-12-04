import { ApiResponse } from '../../utils/ApiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as projectsService from './projects.service.js';

export const createProject = asyncHandler(async (req, res) => {
  const project = await projectsService.createProject(
    req.teamId,
    req.auth.userId,
    req.validated.body
  );
  res.status(201).json(new ApiResponse('Project created successfully', {
    project,
    permissions: { role: req.teamMembership.role }
  }));
});

export const listProjects = asyncHandler(async (req, res) => {
  const projects = await projectsService.listProjects(req.teamId);
  res.status(200).json(new ApiResponse('Projects retrieved', {
    projects,
    permissions: { role: req.teamMembership.role }
  }));
});

export const getProject = asyncHandler(async (req, res) => {
  const project = await projectsService.getProject(req.projectId);
  res.status(200).json(new ApiResponse('Project retrieved', {
    project,
    permissions: { role: req.teamMembership.role }
  }));
});

export const updateProject = asyncHandler(async (req, res) => {
  const project = await projectsService.updateProject(
    req.projectId,
    req.validated.body,
    req.auth.userId
  );
  res.status(200).json(new ApiResponse('Project updated successfully', { project }));
});

export const deleteProject = asyncHandler(async (req, res) => {
  await projectsService.deleteProject(req.projectId, req.auth.userId);
  res.status(200).json(new ApiResponse('Project deleted successfully'));
});

export const getProjectProgress = asyncHandler(async (req, res) => {
  const progress = await projectsService.getProjectProgress(req.projectId);
  res.status(200).json(new ApiResponse('Project progress retrieved', { progress }));
});
