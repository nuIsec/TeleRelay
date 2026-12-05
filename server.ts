import http from 'node:http';
import express from 'express';
import helmet from 'helmet';
import next from 'next';
import { getHost, getPort, isTrustProxyEnabled, logStartupEnvStatus } from './lib/env.ts';
import { ensureSchema, isMysqlConfigured } from './lib/db.ts';
import { recoverInterruptedExtractionJobs } from './services/extraction.service.ts';
import { recoverInterruptedInvitationJobs } from './services/invitation.service.ts';

const dev = process.env.NODE_ENV !== 'production';
const host = getHost();
const port = getPort();

async function bootstrap() {
  logStartupEnvStatus();

  if (isMysqlConfigured()) {
    try {
      await ensureSchema();
      await recoverInterruptedExtractionJobs();
      await recoverInterruptedInvitationJobs();
    } catch (err) {
      console.warn(
        '[TeleRelay] Database schema check deferred:',
        err instanceof Error ? err.message : 'Connection unavailable'
      );
    }
  }

  const nextApp = next({ dev, hostname: host, port });
  const handle = nextApp.getRequestHandler();
  await nextApp.prepare();

  const app = express();
  app.disable('x-powered-by');

  if (isTrustProxyEnabled()) {
    app.set('trust proxy', 1);
  }

  app.use(
    helmet({
      contentSecurityPolicy: false, // Managed in next.config.ts headers
      crossOriginEmbedderPolicy: false,
      frameguard: false, // Managed via CSP frame-ancestors
    })
  );

  app.all(/.*/, (req, res) => {
    return handle(req, res);
  });

  const server = http.createServer(app);
  server.listen(port, host, () => {
    console.info(`[TeleRelay] Server listening on http://${host}:${port} (env=${process.env.NODE_ENV || 'development'})`);
  });

  const shutdown = (signal: string) => {
    console.info(`[TeleRelay] Received ${signal}, shutting down cleanly...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[TeleRelay] Fatal startup error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
