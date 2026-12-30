const ApiError = require('../utils/ApiError');

function validate(schema, source = 'body', onValidationError = null) {
  return async (req, _res, next) => {
    const result = schema.safeParse(req[source] || {});
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      }));
      const message = details[0]?.message || 'Validation failed';
      if (typeof onValidationError === 'function') {
        try {
          await onValidationError(req, message, details);
        } catch {
          // do not mask validation error
        }
      }
      return next(new ApiError(400, message, details, 'VALIDATION_ERROR'));
    }
    if (source === 'query') {
      req.validatedQuery = result.data;
    } else if (source === 'params') {
      req.validatedParams = result.data;
    } else {
      req.body = result.data;
    }
    next();
  };
}

module.exports = { validate };
