const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const redis = require('../lib/redis');
const config = require('../config');
const validate = require('../middleware/validate');
const auth = require('../middleware/auth');
const asyncHandler = require('../utils/asyncHandler');
const { HttpError } = require('../utils/errors');
const { ok, created } = require('../utils/response');
const { signAccess, signRefresh, verifyRefresh } = require('../utils/jwt');

const email = z.string().trim().toLowerCase().email('Некорректный email');

const registerSchema = z.object({
  email,
  name: z.string().trim().min(2, 'Имя минимум 2 символа').max(50),
  password: z.string().min(6, 'Пароль минимум 6 символов').max(72),
});
const loginSchema = z.object({ email, password: z.string().min(1, 'Введите пароль') });
const refreshSchema = z.object({ refreshToken: z.string().min(1, 'Нужен refreshToken') });

const publicUser = (u) => ({
  id: u.id, email: u.email, name: u.name, role: u.role, createdAt: u.createdAt,
});

async function issueTokens(user) {
  const accessToken = signAccess(user);
  const { token: refreshToken, jti } = signRefresh(user);
  await redis.set(`refresh:${user.id}:${jti}`, '1', 'EX', config.jwt.refreshTtlSec);
  return { accessToken, refreshToken };
}

router.post('/register', validate(registerSchema), asyncHandler(async (req, res) => {
  const { email, name, password } = req.body;
  if (await prisma.user.findUnique({ where: { email } })) {
    throw new HttpError(409, 'Пользователь с таким email уже существует');
  }
  const user = await prisma.user.create({
    data: {
      email,
      name,
      passwordHash: await bcrypt.hash(password, 10),
      role: config.adminEmail && email === config.adminEmail ? 'ADMIN' : 'USER',
    },
  });
  created(res, { user: publicUser(user), ...(await issueTokens(user)) });
}));

router.post('/login', validate(loginSchema), asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new HttpError(401, 'Неверный email или пароль');
  }
  ok(res, { user: publicUser(user), ...(await issueTokens(user)) });
}));

router.post('/refresh', validate(refreshSchema), asyncHandler(async (req, res) => {
  let payload;
  try {
    payload = verifyRefresh(req.body.refreshToken);
  } catch {
    throw new HttpError(401, 'Refresh-токен недействителен или просрочен');
  }
  const key = `refresh:${payload.sub}:${payload.jti}`;
  if (!(await redis.get(key))) {
    throw new HttpError(401, 'Refresh-токен отозван или уже использован');
  }
  await redis.del(key); // ротация: старый токен больше не работает
  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) throw new HttpError(401, 'Пользователь не найден');
  ok(res, await issueTokens(user));
}));

router.post('/logout', validate(refreshSchema), asyncHandler(async (req, res) => {
  try {
    const payload = verifyRefresh(req.body.refreshToken);
    await redis.del(`refresh:${payload.sub}:${payload.jti}`);
  } catch {
    // токен уже невалиден, выход считается выполненным
  }
  ok(res, { message: 'Вы вышли из системы' });
}));

router.get('/me', auth, asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!user) throw new HttpError(404, 'Пользователь не найден');
  ok(res, publicUser(user));
}));

module.exports = router;