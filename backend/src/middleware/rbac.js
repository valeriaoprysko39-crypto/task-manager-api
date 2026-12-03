const { HttpError } = require('../utils/errors');

const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role)
    ? next()
    : next(new HttpError(403, 'Недостаточно прав'));

const isAdmin = (user) => user.role === 'ADMIN';

// проверка владельца ресурса: админу можно всё
const assertOwnerOrAdmin = (user, ownerId) => {
  if (!isAdmin(user) && user.id !== ownerId) {
    throw new HttpError(403, 'Вы не являетесь владельцем этого ресурса');
  }
};

module.exports = { requireRole, isAdmin, assertOwnerOrAdmin };