import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { ApiResponse } from '../../utils/ApiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as authService from './auth.service.js';
import * as userService from '../users/users.service.js';

const REFRESH_COOKIE = 'refreshToken';
const refreshCookieOptions = {
  httpOnly: true,
  secure:
    env.COOKIE_SECURE ||
    env.NODE_ENV === 'production' ||
    env.REFRESH_COOKIE_SAME_SITE === 'none',
  sameSite: env.REFRESH_COOKIE_SAME_SITE,
  path: '/api/v1/auth'
};

function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE, token, {
    ...refreshCookieOptions,
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE, refreshCookieOptions);
}

function clientMetadata(req) {
  return {
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  };
}

export const register = asyncHandler(async (req, res) => {
  const result = await authService.register(req.validated.body, clientMetadata(req));
  setRefreshCookie(res, result.refreshToken);
  res.status(201).json(
    new ApiResponse('Account registered successfully', {
      user: result.user,
      accessToken: result.accessToken
    })
  );
});

export const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.validated.body, clientMetadata(req));
  setRefreshCookie(res, result.refreshToken);
  res.status(200).json(
    new ApiResponse('Login successful', {
      user: result.user,
      accessToken: result.accessToken
    })
  );
});

export const refresh = asyncHandler(async (req, res) => {
  const token = req.cookies[REFRESH_COOKIE];

  try {
    const result = await authService.refresh(token);
    setRefreshCookie(res, result.refreshToken);
    res.status(200).json(
      new ApiResponse('Access token refreshed', {
        user: result.user,
        accessToken: result.accessToken
      })
    );
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 401) {
      clearRefreshCookie(res);
    }
    throw error;
  }
});

export const logout = asyncHandler(async (req, res) => {
  await authService.logout(req.cookies[REFRESH_COOKIE]);
  clearRefreshCookie(res);
  res.status(200).json(new ApiResponse('Logged out successfully'));
});

export const me = asyncHandler(async (req, res) => {
  const user = await userService.getCurrentUser(req.auth.userId);
  res.status(200).json(new ApiResponse('Current user retrieved', { user }));
});

export const changePassword = asyncHandler(async (req, res) => {
  await authService.changePassword(req.auth.userId, req.validated.body);
  clearRefreshCookie(res);
  res.status(200).json(new ApiResponse('Password changed; sign in again to continue'));
});

export const forgotPassword = asyncHandler(async (req, res) => {
  await authService.requestPasswordReset(req.validated.body.email);
  res.status(200).json(
    new ApiResponse('If an account exists for that email, password reset instructions have been sent')
  );
});

export const resetPassword = asyncHandler(async (req, res) => {
  await authService.resetPassword(req.validated.body);
  res.status(200).json(new ApiResponse('Password reset successfully; sign in with your new password'));
});
