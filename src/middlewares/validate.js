import { AppError } from '../utils/apiError.js';

export function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const firstIssue = result.error.issues[0];
      const msg = firstIssue?.message || 'البيانات المدخلة غير صالحة.';
      return next(
        new AppError(msg, 400, {
          fields: result.error.flatten().fieldErrors,
        })
      );
    }
    req[source] = result.data;
    return next();
  };
}
