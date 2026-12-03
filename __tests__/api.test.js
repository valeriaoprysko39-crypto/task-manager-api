jest.mock('../src/lib/redis', () => {
  const store = new Map();
  return {
    set: async (key, value) => { store.set(key, value); return 'OK'; },
    get: async (key) => (store.has(key) ? store.get(key) : null),
    del: async (key) => (store.delete(key) ? 1 : 0),
  };
});

const request = require('supertest');
const app = require('../src/app');
const prisma = require('../src/lib/prisma');

const rnd = () => Math.random().toString(36).slice(2, 8);
const users = {
  a: { email: `a_${rnd()}@test.com`, name: 'Анна', password: 'secret123' },
  b: { email: `b_${rnd()}@test.com`, name: 'Борис', password: 'secret123' },
  admin: { email: `admin_${rnd()}@test.com`, name: 'Админ', password: 'secret123' },
};
const bearer = (t) => ({ Authorization: `Bearer ${t}` });

let tokenA, tokenB, tokenAdmin, refreshA, projectId, taskId;

beforeAll(async () => {
  const a = await request(app).post('/api/auth/register').send(users.a);
  tokenA = a.body.data.accessToken;
  refreshA = a.body.data.refreshToken;
  const b = await request(app).post('/api/auth/register').send(users.b);
  tokenB = b.body.data.accessToken;

  await request(app).post('/api/auth/register').send(users.admin);
  await prisma.user.update({ where: { email: users.admin.email }, data: { role: 'ADMIN' } });
  const adm = await request(app).post('/api/auth/login')
    .send({ email: users.admin.email, password: users.admin.password });
  tokenAdmin = adm.body.data.accessToken;
});

afterAll(async () => {
  await prisma.user.deleteMany({
    where: { email: { in: Object.values(users).map((u) => u.email) } },
  });
  await prisma.$disconnect();
});

describe('Авторизация', () => {
  test('регистрация: 201 и выдача токенов', async () => {
    const res = await request(app).post('/api/auth/register')
      .send({ email: `new_${rnd()}@test.com`, name: 'Новый', password: 'secret123' });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeDefined();
    expect(res.body.data.user.passwordHash).toBeUndefined();
    await prisma.user.delete({ where: { email: res.body.data.user.email } });
  });

  test('регистрация: повторный email даёт 409', async () => {
    const res = await request(app).post('/api/auth/register').send(users.a);
    expect(res.status).toBe(409);
  });

  test('регистрация: невалидные данные дают 400', async () => {
    const res = await request(app).post('/api/auth/register')
      .send({ email: 'не-email', name: 'А', password: '1' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.length).toBeGreaterThan(0);
  });

  test('логин: успешный вход', async () => {
    const res = await request(app).post('/api/auth/login')
      .send({ email: users.a.email, password: users.a.password });
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
  });

  test('логин: неверный пароль даёт 401', async () => {
    const res = await request(app).post('/api/auth/login')
      .send({ email: users.a.email, password: 'wrong-password' });
    expect(res.status).toBe(401);
  });

  test('refresh: выдаёт новую пару, старый токен перестаёт работать', async () => {
    const res = await request(app).post('/api/auth/refresh').send({ refreshToken: refreshA });
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
    const again = await request(app).post('/api/auth/refresh').send({ refreshToken: refreshA });
    expect(again.status).toBe(401);
  });

  test('защищённый маршрут без токена даёт 401', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });
});

describe('CRUD с авторизацией', () => {
  test('создание проекта', async () => {
    const res = await request(app).post('/api/projects').set(bearer(tokenA))
      .send({ title: 'Мой проект' });
    expect(res.status).toBe(201);
    projectId = res.body.data.id;
  });

  test('создание задачи', async () => {
    const res = await request(app).post('/api/tasks').set(bearer(tokenA))
      .send({ title: 'Первая задача', priority: 'HIGH', projectId });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('TODO');
    taskId = res.body.data.id;
  });

  test('создание задачи без названия даёт 400', async () => {
    const res = await request(app).post('/api/tasks').set(bearer(tokenA)).send({ projectId });
    expect(res.status).toBe(400);
  });

  test('список задач: фильтрация и пагинация', async () => {
    await request(app).post('/api/tasks').set(bearer(tokenA))
      .send({ title: 'Вторая задача', priority: 'LOW', projectId });
    const res = await request(app)
      .get('/api/tasks?priority=HIGH&page=1&limit=5').set(bearer(tokenA));
    expect(res.status).toBe(200);
    expect(res.body.meta).toMatchObject({ page: 1, limit: 5 });
    expect(res.body.data.every((t) => t.priority === 'HIGH')).toBe(true);
  });

  test('обновление своей задачи', async () => {
    const res = await request(app).patch(`/api/tasks/${taskId}`).set(bearer(tokenA))
      .send({ status: 'IN_PROGRESS' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('IN_PROGRESS');
  });
});

describe('Права доступа', () => {
  test('чужую задачу нельзя изменить: 403', async () => {
    const res = await request(app).patch(`/api/tasks/${taskId}`).set(bearer(tokenB))
      .send({ title: 'Взлом' });
    expect(res.status).toBe(403);
  });

  test('чужие задачи не попадают в список', async () => {
    const res = await request(app).get('/api/tasks').set(bearer(tokenB));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  test('обычный пользователь не имеет доступа к /api/users: 403', async () => {
    const res = await request(app).get('/api/users').set(bearer(tokenA));
    expect(res.status).toBe(403);
  });

  test('админ видит список пользователей', async () => {
    const res = await request(app).get('/api/users').set(bearer(tokenAdmin));
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBeGreaterThanOrEqual(3);
  });

  test('админ может удалить чужую задачу, затем она даёт 404', async () => {
    const del = await request(app).delete(`/api/tasks/${taskId}`).set(bearer(tokenAdmin));
    expect(del.status).toBe(204);
    const get = await request(app).get(`/api/tasks/${taskId}`).set(bearer(tokenA));
    expect(get.status).toBe(404);
  });
});