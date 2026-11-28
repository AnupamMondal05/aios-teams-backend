import { ApiError } from '../utils/ApiError.js';

export function validate(schema, property = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[property]);

    if (!result.success) {
      next(
        new ApiError(
          422,
          'Request validation failed',
          result.error.issues.map((issue) => ({
            field: issue.path.join('.'),
            message: issue.message
          }))
        )
      );
      return;
    }

    req.validated ??= {};
    req.validated[property] = result.data;
    next();
  };
}
