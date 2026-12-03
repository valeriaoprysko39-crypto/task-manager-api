const ref = (n) => ({ $ref: `#/components/schemas/${n}` });
const json = (schema) => ({ 'application/json': { schema } });
const wrap = (n) => ({
  type: 'object',
  properties: { success: { type: 'boolean', example: true }, data: ref(n) },
});
const wrapList = (n) => ({
  type: 'object',
  properties: {
    success: { type: 'boolean', example: true },
    data: { type: 'array', items: ref(n) },
    meta: ref('PaginationMeta'),
  },
});

const errs = {
  400: 'Ошибка валидации',
  401: 'Не авторизован',
  403: 'Недостаточно прав',
  404: 'Не найдено',
  409: 'Конфликт данных',
};

const op = ({ tag, summary, auth = true, parameters = [], body, code = '200', schema, errors = [] }) => ({
  tags: [tag],
  summary,
  ...(auth ? { security: [{ bearerAuth: [] }] } : {}),
  parameters,
  ...(body ? { requestBody: { required: true, content: json(ref(body)) } } : {}),
  responses: {
    [code]: code === '204'
      ? { description: 'Успешно, тело ответа пустое' }
      : { description: 'Успешно', content: json(schema) },
    ...Object.fromEntries(
      errors.map((c) => [c, { description: errs[c], content: json(ref('Error')) }]),
    ),
  },
});

const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } };
const q = (name, schema, description) => ({ name, in: 'query', schema, description });
const pageParams = [
  q('page', { type: 'integer', default: 1, minimum: 1 }, 'Номер страницы'),
  q('limit', { type: 'integer', default: 10, minimum: 1, maximum: 100 }, 'Размер страницы'),
];

const statusEnum = { type: 'string', enum: ['TODO', 'IN_PROGRESS', 'DONE'] };
const priorityEnum = { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] };
const roleEnum = { type: 'string', enum: ['USER', 'ADMIN'] };

module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'Менеджер задач API',
    version: '1.0.0',
    description: 'REST API для управления проектами и задачами. JWT-авторизация (access/refresh), роли USER и ADMIN.',
  },
  tags: [
    { name: 'Авторизация' },
    { name: 'Проекты' },
    { name: 'Задачи' },
    { name: 'Пользователи (ADMIN)' },
  ],
  paths: {
    '/api/auth/register': {
      post: op({ tag: 'Авторизация', summary: 'Регистрация', auth: false, body: 'RegisterInput', code: '201', schema: wrap('AuthResult'), errors: [400, 409] }),
    },
    '/api/auth/login': {
      post: op({ tag: 'Авторизация', summary: 'Вход', auth: false, body: 'LoginInput', schema: wrap('AuthResult'), errors: [400, 401] }),
    },
    '/api/auth/refresh': {
      post: op({ tag: 'Авторизация', summary: 'Обновление пары токенов (старый refresh становится недействительным)', auth: false, body: 'RefreshInput', schema: wrap('TokenPair'), errors: [400, 401] }),
    },
    '/api/auth/logout': {
      post: op({ tag: 'Авторизация', summary: 'Выход (отзыв refresh-токена)', auth: false, body: 'RefreshInput', schema: wrap('Message'), errors: [400] }),
    },
    '/api/auth/me': {
      get: op({ tag: 'Авторизация', summary: 'Текущий пользователь', schema: wrap('User'), errors: [401, 404] }),
    },

    '/api/projects': {
      get: op({
        tag: 'Проекты', summary: 'Список проектов (пользователь видит свои, админ все)',
        parameters: [...pageParams, q('search', { type: 'string' }, 'Поиск по названию')],
        schema: wrapList('Project'), errors: [400, 401],
      }),
      post: op({ tag: 'Проекты', summary: 'Создать проект', body: 'ProjectInput', code: '201', schema: wrap('Project'), errors: [400, 401] }),
    },
    '/api/projects/{id}': {
      get: op({ tag: 'Проекты', summary: 'Получить проект', parameters: [idParam], schema: wrap('Project'), errors: [400, 401, 403, 404] }),
      patch: op({ tag: 'Проекты', summary: 'Изменить проект (владелец или админ)', parameters: [idParam], body: 'ProjectUpdate', schema: wrap('Project'), errors: [400, 401, 403, 404] }),
      delete: op({ tag: 'Проекты', summary: 'Удалить проект вместе с задачами (владелец или админ)', parameters: [idParam], code: '204', errors: [400, 401, 403, 404] }),
    },

    '/api/tasks': {
      get: op({
        tag: 'Задачи', summary: 'Список задач с фильтрами, сортировкой и пагинацией',
        parameters: [
          ...pageParams,
          q('status', statusEnum, 'Фильтр по статусу'),
          q('priority', priorityEnum, 'Фильтр по приоритету'),
          q('projectId', { type: 'integer' }, 'Фильтр по проекту'),
          q('search', { type: 'string' }, 'Поиск по названию'),
          q('sortBy', { type: 'string', enum: ['createdAt', 'dueDate', 'title'], default: 'createdAt' }, 'Поле сортировки'),
          q('order', { type: 'string', enum: ['asc', 'desc'], default: 'desc' }, 'Направление сортировки'),
        ],
        schema: wrapList('Task'), errors: [400, 401],
      }),
      post: op({ tag: 'Задачи', summary: 'Создать задачу в своём проекте', body: 'TaskInput', code: '201', schema: wrap('Task'), errors: [400, 401, 403, 404] }),
    },
    '/api/tasks/{id}': {
      get: op({ tag: 'Задачи', summary: 'Получить задачу', parameters: [idParam], schema: wrap('Task'), errors: [400, 401, 403, 404] }),
      patch: op({ tag: 'Задачи', summary: 'Изменить задачу (владелец или админ)', parameters: [idParam], body: 'TaskUpdate', schema: wrap('Task'), errors: [400, 401, 403, 404] }),
      delete: op({ tag: 'Задачи', summary: 'Удалить задачу (владелец или админ)', parameters: [idParam], code: '204', errors: [400, 401, 403, 404] }),
    },

    '/api/users': {
      get: op({
        tag: 'Пользователи (ADMIN)', summary: 'Список пользователей (только ADMIN)',
        parameters: [...pageParams, q('role', roleEnum, 'Фильтр по роли')],
        schema: wrapList('User'), errors: [400, 401, 403],
      }),
    },
    '/api/users/{id}/role': {
      patch: op({ tag: 'Пользователи (ADMIN)', summary: 'Изменить роль пользователя (только ADMIN)', parameters: [idParam], body: 'RoleInput', schema: wrap('User'), errors: [400, 401, 403, 404] }),
    },
    '/api/users/{id}': {
      delete: op({ tag: 'Пользователи (ADMIN)', summary: 'Удалить пользователя (только ADMIN)', parameters: [idParam], code: '204', errors: [400, 401, 403, 404] }),
    },
  },

  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      User: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          email: { type: 'string', example: 'anna@example.com' },
          name: { type: 'string', example: 'Анна' },
          role: roleEnum,
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      Project: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          title: { type: 'string', example: 'Сайт-портфолио' },
          description: { type: 'string', nullable: true },
          ownerId: { type: 'integer' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      Task: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          title: { type: 'string', example: 'Сверстать главную' },
          description: { type: 'string', nullable: true },
          status: statusEnum,
          priority: priorityEnum,
          dueDate: { type: 'string', format: 'date-time', nullable: true },
          projectId: { type: 'integer' },
          ownerId: { type: 'integer' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      RegisterInput: {
        type: 'object', required: ['email', 'name', 'password'],
        properties: {
          email: { type: 'string', example: 'anna@example.com' },
          name: { type: 'string', minLength: 2, example: 'Анна' },
          password: { type: 'string', minLength: 6, example: 'secret123' },
        },
      },
      LoginInput: {
        type: 'object', required: ['email', 'password'],
        properties: {
          email: { type: 'string', example: 'anna@example.com' },
          password: { type: 'string', example: 'secret123' },
        },
      },
      RefreshInput: {
        type: 'object', required: ['refreshToken'],
        properties: { refreshToken: { type: 'string' } },
      },
      TokenPair: {
        type: 'object',
        properties: { accessToken: { type: 'string' }, refreshToken: { type: 'string' } },
      },
      AuthResult: {
        type: 'object',
        properties: {
          user: ref('User'),
          accessToken: { type: 'string' },
          refreshToken: { type: 'string' },
        },
      },
      ProjectInput: {
        type: 'object', required: ['title'],
        properties: { title: { type: 'string', example: 'Сайт-портфолио' }, description: { type: 'string' } },
      },
      ProjectUpdate: {
        type: 'object',
        properties: { title: { type: 'string' }, description: { type: 'string' } },
      },
      TaskInput: {
        type: 'object', required: ['title', 'projectId'],
        properties: {
          title: { type: 'string', example: 'Сверстать главную' },
          description: { type: 'string' },
          status: statusEnum,
          priority: priorityEnum,
          dueDate: { type: 'string', format: 'date-time' },
          projectId: { type: 'integer', example: 1 },
        },
      },
      TaskUpdate: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          status: statusEnum,
          priority: priorityEnum,
          dueDate: { type: 'string', format: 'date-time' },
        },
      },
      RoleInput: { type: 'object', required: ['role'], properties: { role: roleEnum } },
      Message: { type: 'object', properties: { message: { type: 'string' } } },
      PaginationMeta: {
        type: 'object',
        properties: {
          page: { type: 'integer' },
          limit: { type: 'integer' },
          total: { type: 'integer' },
          totalPages: { type: 'integer' },
        },
      },
      Error: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: {
              message: { type: 'string', example: 'Ошибка валидации' },
              details: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { field: { type: 'string' }, message: { type: 'string' } },
                },
              },
            },
          },
        },
      },
    },
  },
};