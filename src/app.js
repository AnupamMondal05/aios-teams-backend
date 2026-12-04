import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { prisma } from './config/database.js';
import { corsOptions } from './config/cors.js';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { asyncHandler } from './utils/asyncHandler.js';
import { ApiResponse } from './utils/ApiResponse.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { teamsRouter } from './modules/teams/teams.routes.js';
import { projectsRouter } from './modules/projects/projects.routes.js';
import { tasksRouter } from './modules/tasks/tasks.routes.js';
import { meetingsRouter } from './modules/meetings/meetings.routes.js';
import { meetingIntelligenceRouter } from './modules/ai/meeting-intelligence/meeting-intelligence.routes.js';
import { actionItemsRouter } from './modules/action-items/action-items.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { searchRouter } from './modules/search/search.routes.js';

export const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/users', usersRouter);
app.use('/api/v1', teamsRouter);
app.use('/api/v1', projectsRouter);
app.use('/api/v1', tasksRouter);
app.use('/api/v1', meetingIntelligenceRouter);
app.use('/api/v1', actionItemsRouter);
app.use('/api/v1', meetingsRouter);
app.use('/api/v1', dashboardRouter);
app.use('/api/v1', notificationsRouter);
app.use('/api/v1', searchRouter);

app.get('/', (_req, res) => {
  res.status(200).json(
    new ApiResponse('AI Operating System for Teams API is running', {
      version: 'v1',
      apiBaseUrl: '/api/v1',
      healthCheckUrl: '/api/v1/health'
    })
  );
});

app.get(
  '/api/v1/health',
  asyncHandler(async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json(new ApiResponse('Service is healthy', { database: 'connected' }));
  })
);

app.get('/api/v1', (_req, res) => {
  res.status(200).json(
    new ApiResponse('AI Operating System for Teams API', {
      version: 'v1',
      environment: env.NODE_ENV
    })
  );
});

app.use(notFoundHandler);
app.use(errorHandler);
