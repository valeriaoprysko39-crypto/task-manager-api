const { HttpError } = require('../utils/errors');

const notFound = (req, res, next) =>
  next(new HttpError(404, 'Маршрут не найден'));

const errorHandler = (err, req, res, next) => {
  if (err.type === 'entity.parse.failed') err = new HttpError(400, 'Некорректный JSON');
  if (err.code === 'P2002') err = new HttpError(409, 'Запись с такими данными уже существует');
  if (err.code === 'P2025') err = new HttpError(404, 'Запись не найдена');

  const status = err.status || 500;
  if (status === 500) console.error(err);

  res.status(status).json({
    success: false,
    error: {
      message: status === 500 ? 'Внутренняя ошибка сервера' : err.message,
      ...(err.details ? { details: err.details } : {}),
    },
  });
};

module.exports = { notFound, errorHandler };