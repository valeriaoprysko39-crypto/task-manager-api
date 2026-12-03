const router = require('express').Router();
const { z } = require('zod');
const prisma = require('../lib/prisma');
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { assertOwnerOrAdmin, isAdmin } = require('../middleware/rbac');
const asyncHandler = require('../utils/asyncHandler');
const { HttpError } = require('../utils/errors');
const { ok, created, noContent, paginationMeta } = require('../utils/response');

const idSchema = z.object({ id: z.coerce.number().int().positive() });

const createSchema = z.object({
  title: z.string().trim().min(1, 'Название обязательно').max(100),
  description: z.string().max(500).optional(),
});
const updateSchema = createSchema
  .partial()
  .refine((o) => Object.keys(o).length > 0, { message: 'Передайте хотя бы одно поле' });

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().min(1).optional(),
});

router.use(auth);

async function getOr404(id) {
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project) throw new HttpError(404, 'Проект не найден');
  return project;
}

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  const { page, limit, search } = req.valid.query;
  const where = {
    ...(isAdmin(req.user) ? {} : { ownerId: req.user.id }),
    ...(search ? { title: { contains: search, mode: 'insensitive' } } : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.project.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: { _count: { select: { tasks: true } } },
    }),
    prisma.project.count({ where }),
  ]);
  ok(res, items, paginationMeta(page, limit, total));
}));

router.post('/', validate(createSchema), asyncHandler(async (req, res) => {
  const project = await prisma.project.create({
    data: { ...req.body, ownerId: req.user.id },
  });
  created(res, project);
}));

router.get('/:id', validate(idSchema, 'params'), asyncHandler(async (req, res) => {
  const project = await getOr404(req.valid.params.id);
  assertOwnerOrAdmin(req.user, project.ownerId);
  ok(res, project);
}));

router.patch('/:id', validate(idSchema, 'params'), validate(updateSchema), asyncHandler(async (req, res) => {
  const project = await getOr404(req.valid.params.id);
  assertOwnerOrAdmin(req.user, project.ownerId);
  ok(res, await prisma.project.update({ where: { id: project.id }, data: req.body }));
}));

router.delete('/:id', validate(idSchema, 'params'), asyncHandler(async (req, res) => {
  const project = await getOr404(req.valid.params.id);
  assertOwnerOrAdmin(req.user, project.ownerId);
  await prisma.project.delete({ where: { id: project.id } });
  noContent(res);
}));

module.exports = router;