import { createApp } from './app.js';
import { env } from './config/environment.js';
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

// Graceful shutdown handling
const handleGracefulShutdown = (signal: string) => {
  logger.info(`Received ${signal}. Shutting down Vaultify server securely...`);
  server.close(() => {
    logger.info('HTTP server closed. Exiting process safely.');
    process.exit(0);
  });

  setTimeout(() => {
    logger.error('Forced shutdown due to timeout.');
    process.exit(1);
  }, 10000);
};

process.on('SIGTERM', () => handleGracefulShutdown('SIGTERM'));
process.on('SIGINT', () => handleGracefulShutdown('SIGINT'));

export default server;
