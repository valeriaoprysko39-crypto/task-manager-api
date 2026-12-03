const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const config = require('../config');

const signAccess = (user) =>
  jwt.sign({ sub: user.id, role: user.role }, config.jwt.accessSecret, {
    expiresIn: config.jwt.accessTtl,
  });

const signRefresh = (user) => {
  const jti = crypto.randomUUID();
  const token = jwt.sign({ sub: user.id, jti }, config.jwt.refreshSecret, {
    expiresIn: config.jwt.refreshTtlSec,
  });
  return { token, jti };
};

const verifyAccess = (token) => jwt.verify(token, config.jwt.accessSecret);
const verifyRefresh = (token) => jwt.verify(token, config.jwt.refreshSecret);

module.exports = { signAccess, signRefresh, verifyAccess, verifyRefresh };