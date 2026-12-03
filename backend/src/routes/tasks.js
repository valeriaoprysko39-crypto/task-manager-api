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
const status = z.enum(['TODO', 'IN_PROGRESS', 'DONE']);
const priority = z.enum(['LOW', 'MEDIUM', 'HIGH']);

const createSchema = z.object({
  title: z.string().trim().min(1, 'Название обязательно').max(150),
  description: z.string().max(2000).optional(),
  status: status.optional(),
  priority: priority.optional(),
  dueDate: z.coerce.date().optional(),
  projectId: z.number().int().positive(),
});
const updateSchema = createSchema
  .omit({ projectId: true })
  .partial()
  .refine((o) => Object.keys(o).length > 0, { message: 'Передайте хотя бы одно поле' });

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  status: status.optional(),
  priority: priority.optional(),
  projectId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().min(1).optional(),
  sortBy: z.enum(['createdAt', 'dueDate', 'title']).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

router.use(auth);

async function getOr404(id) {
  const task = await prisma.task.findUnique({ where: { id } });
  if (!task) throw new HttpError(404, 'Задача не найдена');
  return task;
}

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  const { page, limit, sortBy, order, search, ...filters } = req.valid.query;
  const where = {
    ...(isAdmin(req.user) ? {} : { ownerId: req.user.id }),
    ...filters, // status, priority, projectId
    ...(search ? { title: { contains: search, mode: 'insensitive' } } : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.task.findMany({
      where,
      orderBy: { [sortBy]: order },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.task.count({ where }),
  ]);
  ok(res, items, paginationMeta(page, limit, total));
}));

router.post('/', validate(createSchema), asyncHandler(async (req, res) => {
  const project = await prisma.project.findUnique({ where: { id: req.body.projectId } });
  if (!project) throw new HttpError(404, 'Проект не найден');
  assertOwnerOrAdmin(req.user, project.ownerId);
  const task = await prisma.task.create({ data: { ...req.body, ownerId: req.user.id } });
  created(res, task);
}));

router.get('/:id', validate(idSchema, 'params'), asyncHandler(async (req, res) => {
  const task = await getOr404(req.valid.params.id);
  assertOwnerOrAdmin(req.user, task.ownerId);
  ok(res, task);
}));

router.patch('/:id', validate(idSchema, 'params'), validate(updateSchema), asyncHandler(async (req, res) => {
  const task = await getOr404(req.valid.params.id);
  assertOwnerOrAdmin(req.user, task.ownerId);
  ok(res, await prisma.task.update({ where: { id: task.id }, data: req.body }));
}));

router.delete('/:id', validate(idSchema, 'params'), asyncHandler(async (req, res) => {
  const task = await getOr404(req.valid.params.id);
  assertOwnerOrAdmin(req.user, task.ownerId);
  await prisma.task.delete({ where: { id: task.id } });
  noContent(res);
}));

module.exports = router;