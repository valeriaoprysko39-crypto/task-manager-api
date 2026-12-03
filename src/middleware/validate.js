const { HttpError } = require('../utils/errors');
module.exports = (schema, source = 'body') => (req, res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) {
    const details = result.error.issues.map((i) => ({
      field: i.path.join('.'),
      message: i.message,
    }));
    return next(new HttpError(400, 'Ошибка валидации', details));
  }
  req.valid = req.valid || {};
  req.valid[source] = result.data;
  if (source === 'body') req.body = result.data;
  next();
};