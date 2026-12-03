const Redis = require('ioredis');
const config = require('../config');

const redis = new Redis(config.redisUrl, { maxRetriesPerRequest: 3 });
redis.on('error', (e) => console.error('Redis:', e.message));

module.exports = redis;