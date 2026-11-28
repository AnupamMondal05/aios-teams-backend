import { ApiResponse } from '../../utils/ApiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as dashboardService from './dashboard.service.js';

export const overview = asyncHandler(async (req, res) => {
  const data = await dashboardService.getOverview(req.auth.userId, req.validated.query);
  res.status(200).json(new ApiResponse('Dashboard overview retrieved', data));
});

export const tasks = asyncHandler(async (req, res) => {
  const data = await dashboardService.getDashboardTasks(req.auth.userId, req.validated.query);
  res.status(200).json(new ApiResponse('Dashboard tasks retrieved', data));
});

export const teamProductivity = asyncHandler(async (req, res) => {
  const data = await dashboardService.getTeamProductivity(req.auth.userId, req.validated.query);
  res.status(200).json(new ApiResponse('Team productivity retrieved', data));
});

export const upcomingDeadlines = asyncHandler(async (req, res) => {
  const deadlines = await dashboardService.getUpcomingDeadlines(req.auth.userId, req.validated.query);
  res.status(200).json(new ApiResponse('Upcoming deadlines retrieved', { deadlines }));
});

export const recentActivities = asyncHandler(async (req, res) => {
  const activities = await dashboardService.getRecentActivities(req.auth.userId, req.validated.query);
  res.status(200).json(new ApiResponse('Recent activities retrieved', { activities }));
});
