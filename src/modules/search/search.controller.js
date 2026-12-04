import { ApiResponse } from '../../utils/ApiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { searchWorkspace } from './search.service.js';

export const search = asyncHandler(async (req, res) => {
  const result = await searchWorkspace(req.auth.userId, req.validated.query);
  res.status(200).json(new ApiResponse('Search results retrieved', result));
});
