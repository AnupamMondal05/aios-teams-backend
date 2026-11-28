import { ApiError } from '../utils/ApiError.js';

export function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.auth) {
      next(new ApiError(401, 'Authentication required'));
      return;
    }

    if (!allowedRoles.includes(req.auth.teamRole)) {
      next(new ApiError(403, 'You do not have permission to perform this action'));
      return;
    }

    next();
  };
}
