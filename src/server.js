try { process.loadEnvFile?.(); } catch {}

import { createServer } from './index.js';

const port = Number(process.env.PORT ?? 3000);
const { server, store, close } = createServer();

// One bad request or table must not drop every other player: log it and keep serving.
const report = (code) => (err) => {
  console.error(`[${code}]`, err?.stack ?? err);
  store.recordError('fatal', code, err?.message ?? String(err));
};
process.on('uncaughtException', report('UNCAUGHT'));
process.on('unhandledRejection', report('UNHANDLED_REJECTION'));

// Flush and close the database cleanly on restart/deploy.
let closing = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (closing) return;
    closing = true;
    try {
      close();
    } finally {
      process.exit(0);
    }
  });
}

// A server that cannot listen must exit (so PM2 restarts it) rather than sit idle.
server.on('error', (err) => {
  console.error('[listen]', err.message);
  process.exit(1);
});
server.listen(port, () => console.log(`Chowkra server listening on :${port}`));
