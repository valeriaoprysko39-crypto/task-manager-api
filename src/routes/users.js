const router = require('express').Router();
const { z } = require('zod');
const prisma = require('../lib/prisma');
const auth = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const { HttpError } = require('../utils/errors');
const { ok, noContent, paginationMeta } = require('../utils/response');

const idSchema = z.object({ id: z.coerce.number().int().positive() });
const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  role: z.enum(['USER', 'ADMIN']).optional(),
});
const roleSchema = z.object({ role: z.enum(['USER', 'ADMIN']) });

const select = { id: true, email: true, name: true, role: true, createdAt: true };

router.use(auth, requireRole('ADMIN'));

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  const { page, limit, role } = req.valid.query;
  const where = role ? { role } : {};
  const [items, total] = await prisma.$transaction([
    prisma.user.findMany({ where, select, orderBy: { id: 'asc' }, skip: (page - 1) * limit, take: limit }),
    prisma.user.count({ where }),
  ]);
  ok(res, items, paginationMeta(page, limit, total));
}));

router.patch('/:id/role', validate(idSchema, 'params'), validate(roleSchema), asyncHandler(async (req, res) => {
  const { id } = req.valid.params;
  if (id === req.user.id) throw new HttpError(400, 'Нельзя менять собственную роль');
  ok(res, await prisma.user.update({ where: { id }, data: { role: req.body.role }, select }));
}));

router.delete('/:id', validate(idSchema, 'params'), asyncHandler(async (req, res) => {
  const { id } = req.valid.params;
  if (id === req.user.id) throw new HttpError(400, 'Нельзя удалить самого себя');
  await prisma.user.delete({ where: { id } });
  noContent(res);
}));

module.exports = router;