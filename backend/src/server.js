const app = require('./app');
const config = require('./config');

process.on('unhandledRejection', (e) => console.error('unhandledRejection:', e));
process.on('uncaughtException', (e) => console.error('uncaughtException:', e));

app.listen(config.port, () => {
  console.log(`Сервер запущен: http://localhost:${config.port} (документация: /api/docs)`);
});