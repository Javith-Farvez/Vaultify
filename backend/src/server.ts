import { createApp } from './app.js';
import { env } from './config/environment.js';
import prisma from './config/database.js';
import { logger } from './utils/logger.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(`
  ======================================================
  🛡️  VAULTIFY SECURITY CORE API SERVER INITIALIZED
  ======================================================
  Status:      OPERATIONAL
  Environment: ${env.NODE_ENV}
  Port:        ${env.PORT}
  Healthcheck: http://localhost:${env.PORT}/api/health
  Frontend:    ${env.FRONTEND_URL}
  ======================================================
  `);
});

let isShuttingDown = false;

const disconnectPrismaSafely = async (): Promise<void> => {
  try {
    await prisma.$disconnect();
  } catch (err) {
    logger.error('Error disconnecting Prisma client during shutdown', {
      message: err instanceof Error ? err.message : 'Unknown disconnect error',
    });
  }
};

// Startup failure handling
server.on('error', async (err: NodeJS.ErrnoException) => {
  logger.error('Failed to start Vaultify HTTP server', {
    code: err.code,
    message: err.message,
    port: env.PORT,
  });
  await disconnectPrismaSafely();
  process.exit(1);
});

// Single-shot graceful shutdown handling (HTTP server + Prisma client)
const handleGracefulShutdown = (signal: string) => {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info(`Received ${signal}. Shutting down Vaultify server securely...`);

  const forceExitTimer = setTimeout(async () => {
    logger.error('Forced shutdown due to graceful close timeout.');
    await disconnectPrismaSafely();
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  server.close(async (closeErr) => {
    clearTimeout(forceExitTimer);
    if (closeErr) {
      logger.error('Error closing HTTP server during shutdown', {
        message: closeErr.message,
      });
    }
    await disconnectPrismaSafely();
    logger.info('HTTP server and database connections closed. Exiting process safely.');
    process.exit(closeErr ? 1 : 0);
  });
};

process.once('SIGTERM', () => handleGracefulShutdown('SIGTERM'));
process.once('SIGINT', () => handleGracefulShutdown('SIGINT'));

export default server;
