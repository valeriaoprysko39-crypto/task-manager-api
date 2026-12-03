const path = require('path');

require('dotenv').config({
  path: path.resolve(__dirname, '../../../.env'),
  quiet: true,
});

const required = ['DATABASE_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];

for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Не задана переменная окружения ${key}`);
  }
}

module.exports = {
  port: Number(process.env.PORT) || 3000,
  env: process.env.NODE_ENV || 'development',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  adminEmail: (process.env.ADMIN_EMAIL || '').toLowerCase(),
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET,
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshTtlSec: Number(process.env.JWT_REFRESH_TTL_SEC) || 7 * 24 * 3600,
  },
};
