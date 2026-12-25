import http from 'http';
import { createApp } from './app';
import { env } from './config/env';
import { connectDatabase, disconnectDatabase, ensureUploadDirs } from './config/db';
import { initSockets } from './sockets/simulationSocket';
import { stopAllSimulations } from './services/simulationRunner';

async function bootstrap(): Promise<void> {
  ensureUploadDirs();
  await connectDatabase();

  const app = createApp();
  const server = http.createServer(app);
  initSockets(server);

  server.listen(env.port, () => {
    console.log(`[server] Lunar Lander API running at http://localhost:${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async () => {
    console.log('[server] Shutting down gracefully...');
    stopAllSimulations();
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[server] Failed to start:', err);
  process.exit(1);
});
