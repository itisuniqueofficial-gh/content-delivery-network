import { createApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const server = createApp(config);
server.listen(config.port, config.host, () => {
  process.stdout.write(`${JSON.stringify({ ts: new Date().toISOString(), message: 'listening', port: config.port, static: Boolean(config.staticDir) })}\n`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
