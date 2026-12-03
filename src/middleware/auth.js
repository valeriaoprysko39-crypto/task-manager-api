const { verifyAccess } = require('../utils/jwt');
const { HttpError } = require('../utils/errors');

module.exports = (req, res, next) => {
  const [type, token] = (req.headers.authorization || '').split(' ');
  if (type !== 'Bearer' || !token) {
    return next(new HttpError(401, 'Требуется авторизация'));
  }
  try {
    const payload = verifyAccess(token);
    req.user = { id: payload.sub, role: payload.role };
    next();
  } catch {
    next(new HttpError(401, 'Токен недействителен или просрочен'));
  }
};