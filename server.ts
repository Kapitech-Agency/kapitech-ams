import {queueLiveReminders} from './server/postgres-live-reminders';
import {createApiAdmission} from './server/request-admission.ts';
import {applyPublicApiCors, isPublicApiRequest} from './server/public-api-cors.ts';
import {drainInternalNotifications} from './server/postgres-notification-outbox';
import {safeErrorDiagnostic} from './server/safe-error.ts';
import express, { type ErrorRequestHandler } from 'express';
import fs from 'node:fs';
import path from 'path';
import dotenv from 'dotenv';
import { URL } from 'node:url';
import { apiRouter } from './server/routes';
import { getDataSourceMode } from './server/data-source.ts';
import { checkPostgresConnection, closePostgresPool } from './server/postgres.ts';
import { postgresAuthRepository } from './server/postgres-repository.ts';
import { ensurePostgresInitialAdmin } from './server/postgres-bootstrap.ts';
import { ensurePostgresCmsDefaults } from './server/postgres-cms-bootstrap.ts';
import { runPostgresMigrations } from './server/postgres-migrations.ts';
import { flushAuditLogWrites, isDataEncryptionEnabled } from './server/db.ts';
import { isProductionRuntime } from './server/runtime.ts';

dotenv.config();

function validateProductionDataSource(): string | null {
  if (!isProductionRuntime()) return null;

  const mode = (process.env.KAPITECH_DATA_SOURCE || '').trim().toLowerCase();
  if (mode !== 'postgres') {
    return 'Production runtime requires KAPITECH_DATA_SOURCE=postgres.';
  }

  const postgresUrl = process.env.KAPITECH_POSTGRES_URL?.trim();
  if (!postgresUrl) {
    return 'Production runtime requires KAPITECH_POSTGRES_URL.';
  }

  try {
    const parsed = new URL(postgresUrl);
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
      return 'KAPITECH_POSTGRES_URL must use postgres:// or postgresql://.';
    }
    if (!parsed.hostname || !parsed.pathname || parsed.pathname === '/') {
      return 'KAPITECH_POSTGRES_URL must include a PostgreSQL host and database name.';
    }
  } catch {
    return 'KAPITECH_POSTGRES_URL is invalid. Use postgresql://USER:PASSWORD@HOST:PORT/DATABASE and URL-encode special characters in the username/password.';
  }

  if (!process.env.KAPITECH_DATA_ENCRYPTION_KEY?.trim()) {
    return 'Production runtime requires KAPITECH_DATA_ENCRYPTION_KEY.';
  }

  try {
    isDataEncryptionEnabled();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }

  return null;
}

async function startServer() {
  const productionConfigError = validateProductionDataSource();

  const app = express();
  let shuttingDown = false;
  let postgresReady = getDataSourceMode() !== 'postgres' && !productionConfigError;
  let postgresStartupError: string | null = productionConfigError;
  let postgresInitializationInFlight = false;

  const initializePostgres = async (): Promise<void> => {
    if (postgresInitializationInFlight || postgresReady || productionConfigError) return;
    postgresInitializationInFlight = true;
    try {
      await runPostgresMigrations();
      await ensurePostgresInitialAdmin();
      await ensurePostgresCmsDefaults();
      const migratedMfaSecrets = await postgresAuthRepository.migrateLegacyMfaSecrets();
      if (migratedMfaSecrets > 0) {
        console.log(`[Security] Re-encrypted ${migratedMfaSecrets} legacy PostgreSQL MFA secret record(s).`);
      }
      postgresReady = true;
      postgresStartupError = null;
      console.log('[Kapitech AMS] PostgreSQL runtime is ready.');
    } catch (error) {
      postgresReady = false;
      postgresStartupError = 'PostgreSQL initialization failed. Check protected diagnostics.';
      console.error('[Kapitech AMS] PostgreSQL initialization failed. Web runtime remains online and will retry.',safeErrorDiagnostic(error));
    } finally {
      postgresInitializationInFlight = false;
    }
  };
  app.disable('x-powered-by');
  const PORT = Number(process.env.PORT) || 3000;

  // Hostinger/reverse-proxy aware client IP handling for rate limiting and audit logs.
  app.set('trust proxy', 1);

  // Reject new requests while graceful shutdown drains in-flight work and audit writes.
  app.use((_req, res, next) => {
    if (!shuttingDown) {
      next();
      return;
    }
    res.setHeader('Connection', 'close');
    res.status(503).json({ success: false, error: 'Server is shutting down. Please retry shortly.' });
  });

  // Security Headers Middleware
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), usb=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    const publicApiResource = req.path.startsWith('/api/')
      && isPublicApiRequest(req.path.slice('/api'.length), req.method, req.get('Access-Control-Request-Method'));
    res.setHeader('Cross-Origin-Resource-Policy', publicApiResource ? 'cross-origin' : 'same-origin');

    if (isProductionRuntime()) {
      res.setHeader(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "script-src 'self'",
          "style-src 'self' 'unsafe-inline'",
          "font-src 'self' data:",
          "img-src 'self' data: blob: https:",
          "connect-src 'self'",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
          "frame-ancestors 'none'",
          "upgrade-insecure-requests"
        ].join('; ')
      );
      if (req.secure) {
        res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
      }
    }
    next();
  });

  app.use(createApiAdmission());

  // Binary private-document uploads are parsed before the JSON body parser.
  // The vault route is authenticated again inside apiRouter, and files are stored outside public static assets.
  app.put('/api/documents/:id/content', express.raw({ type: () => true, limit: '25mb' }));

  // Body parsers
  app.use(express.json({ limit: '512kb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // Prevent browsers and intermediary caches from storing API responses.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Public website may consume only the explicitly public CMS/lead endpoints.
  // This runs before the database readiness gate so browser preflights can succeed
  // without exposing any authenticated AMS surface.
  app.use('/api', applyPublicApiCors);

  // Keep the private AMS surface out of search indexes and intermediary caches.
  app.use((req, res, next) => {
    if (req.path === '/admin' || req.path.startsWith('/admin/') || req.path === '/api' || req.path.startsWith('/api/')) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    }
    next();
  });

  // Liveness: this endpoint only proves the Node/Express process is alive.
  // It must not depend on PostgreSQL so reverse proxies/load balancers do not
  // mark a healthy process as unavailable while the database is recovering.
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      version: process.env.APP_VERSION || '2.6.0-enterprise',
      services: {
        application: 'healthy'
      },
      time: new Date().toISOString()
    });
  });

  // Readiness: this endpoint proves the application can serve authenticated API work.
  // It intentionally returns 503 until production configuration and PostgreSQL are ready.
  app.get('/api/health/ready', async (_req, res) => {
    if (productionConfigError) {
      res.status(503).json({
        status: 'error',
        version: process.env.APP_VERSION || '2.6.0-enterprise',
        services: {
          application: 'healthy',
          database: 'misconfigured',
          dataSource: 'invalid',
          auth: 'blocked'
        },
        message: productionConfigError
      });
      return;
    }
    try {
      const dataSource = getDataSourceMode();
      let databaseStatus: 'connected' | 'unavailable' = 'connected';
      let databaseLatencyMs: number | undefined;

      if (dataSource === 'postgres') {
        if (!postgresReady) {
          res.status(503).json({
            status: 'starting',
            version: process.env.APP_VERSION || '2.6.0-enterprise',
            services: {
              application: 'healthy',
              database: 'initializing',
              dataSource,
              auth: 'waiting'
            },
            retryAfterSeconds: 10,
            message: postgresStartupError || 'PostgreSQL runtime is initializing.'
          });
          return;
        }
        const postgresHealth = await checkPostgresConnection();
        databaseLatencyMs = postgresHealth.latencyMs;
      } else {
        const { getDatabase } = await import('./server/db');
        getDatabase();
      }

      res.json({
        status: 'ok',
        version: process.env.APP_VERSION || '2.6.0-enterprise',
        services: {
          application: 'healthy',
          database: databaseStatus,
          dataSource,
          databaseLatencyMs,
          auth: 'operational'
        },
        time: new Date().toISOString()
      });
    } catch (error) {
      console.error('Readiness check failed:', safeErrorDiagnostic(error));
      res.status(503).json({
        status: 'error',
        services: {
          application: 'degraded',
          database: 'unavailable',
          auth: 'unknown'
        },
        message: 'Readiness check failed'
      });
    }
  });

  // Keep the web shell online while PostgreSQL initializes or recovers.
  app.use('/api', (req, res, next) => {
    if (req.path === '/health' || req.path === '/health/ready') {
      next();
      return;
    }
    if (productionConfigError) {
      res.status(503).json({
        success: false,
        code: 'PRODUCTION_DATA_SOURCE_MISCONFIGURED',
        error: 'Production API is disabled until the PostgreSQL configuration is corrected.'
      });
      return;
    }
    if (getDataSourceMode() === 'postgres' && !postgresReady) {
      res.setHeader('Retry-After', '10');
      res.status(503).json({
        success: false,
        code: 'DATABASE_STARTING',
        error: 'The application is online, but PostgreSQL is still initializing. Please retry shortly.'
      });
      return;
    }
    next();
  });

  // API Routes
  app.use('/api', apiRouter);

  // Keep unknown API routes as JSON 404s instead of letting SPA fallback return index.html.
  app.use('/api', (_req, res) => {
    res.status(404).json({ success: false, error: 'API route not found.' });
  });

  // Keep unexpected async-handler and body-parser failures in the JSON API contract.
  const apiErrorHandler: ErrorRequestHandler = (error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    const candidate = Number(error?.status ?? error?.statusCode);
    const statusMessages: Record<number, string> = {
      400: 'Invalid request.',
      401: 'Authentication required.',
      403: 'Access denied.',
      404: 'Resource not found.',
      409: 'The request conflicts with the current state.',
      413: 'Request payload is too large.',
      415: 'Unsupported request content type.',
      422: 'Request validation failed.',
      429: 'Too many requests. Please retry shortly.',
      503: 'The service is temporarily unavailable.'
    };
    const status = Object.prototype.hasOwnProperty.call(statusMessages, candidate) ? candidate : 500;
    console.error('[AMS API] Unhandled request error', {
      method: req.method,
      route: typeof req.route?.path==='string'?req.route.path:'unmatched',
      status,
      diagnostic: safeErrorDiagnostic(error)
    });

    res.status(status).json({
      success: false,
      error: statusMessages[status] || 'The request could not be completed by the server.'
    });
  };
  app.use('/api', apiErrorHandler);

  // UAT uses the production-built frontend without activating production runtime or changing loopback isolation.
  const useUatStaticFrontend = process.env.NODE_ENV === 'test' && process.env.KAPITECH_UAT_MODE === 'isolated' && process.env.KAPITECH_UAT_STATIC_BUILD === '1';
  // Vite middleware in dev, static files in prod or isolated built UAT.
  if (!isProductionRuntime() && !useUatStaticFrontend) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Managed Node.js platforms can launch the bundle with a working directory
    // different from the repository root. Resolve the frontend from an actual
    // built index.html instead of assuming process.cwd() is the app root.
    const runtimeEntry = process.argv[1] ? path.resolve(process.argv[1]) : '';
    const runtimeDir = runtimeEntry ? path.dirname(runtimeEntry) : process.cwd();
    const distCandidates = useUatStaticFrontend ? [path.join(process.cwd(), 'dist', 'index.html')] : [
      path.join(runtimeDir, 'index.html'),
      path.join(process.cwd(), 'dist', 'index.html'),
      path.join(process.cwd(), 'index.html')
    ];
    const distIndex = distCandidates.find((candidate) => fs.existsSync(candidate));
    if (useUatStaticFrontend && !distIndex) throw new Error('Isolated UAT requires a successful build in dist.');
    const distPath = distIndex
      ? path.dirname(distIndex)
      : path.join(process.cwd(), 'dist');

    // The build directory contains server.cjs and SQL migrations needed by the
    // runtime, not by the browser. Never expose that directory as a static root.
    // Decode before checking reserved paths so percent-encoded filenames cannot
    // bypass the explicit 404. The scoped static mounts also prevent traversal
    // from reaching any backend artifact, regardless of URL spelling.
    app.use((req, res, next) => {
      let requested: string;
      try {
        requested = path.posix.normalize(decodeURIComponent(req.path).replaceAll('\\', '/')).toLowerCase();
      } catch {
        res.status(400).end();
        return;
      }
      if (requested === '/db' || requested.startsWith('/db/') ||
          /(?:^|\/)server\.cjs(?:$|\/)/.test(requested) ||
          /\.(?:map|sql|cjs)$/.test(requested)) {
        res.status(404).end();
        return;
      }
      next();
    });

    const clientStaticOptions = { index: false as const, dotfiles: 'deny' as const, fallthrough: false };
    app.use('/assets', express.static(path.join(distPath, 'assets'), clientStaticOptions));
    app.use('/fonts', express.static(path.join(distPath, 'fonts'), clientStaticOptions));
    // Keep Vite's existing top-level public image and the SPA navigation shell.
    app.get('/white.png', (_req, res) => res.sendFile(path.join(distPath, 'white.png')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  let deliveryTimer:ReturnType<typeof setInterval>|undefined;let deliveryRunning=false;let lastReminderScan=0;
  const bindHost=process.env.NODE_ENV==='test'?'127.0.0.1':'0.0.0.0';
  const server = app.listen(PORT, bindHost, () => {
    console.log(`[Kapitech AMS Server] Running on http://${bindHost}:${PORT}`);

    if (getDataSourceMode() === 'postgres' && !productionConfigError) {
      void initializePostgres();
      const retryTimer = setInterval(() => {
        if (postgresReady) {
          clearInterval(retryTimer);
          return;
        }
        void initializePostgres();
      }, 10_000);
      retryTimer.unref();
      deliveryTimer=setInterval(()=>{if(!postgresReady||shuttingDown||deliveryRunning)return;deliveryRunning=true;void (async()=>{if(Date.now()-lastReminderScan>=30000){lastReminderScan=Date.now();await queueLiveReminders();}await drainInternalNotifications(30);})().catch(()=>console.warn('[Notifications] Internal outbox retry deferred.')).finally(()=>{deliveryRunning=false;});},5000);deliveryTimer.unref();
    }
  });

  // Bound connection lifetime and header wait time to reduce slow-client resource exhaustion.
  server.requestTimeout = 120_000;
  server.headersTimeout = 20_000;
  server.keepAliveTimeout = 5_000;
  server.maxRequestsPerSocket = 1_000;
  server.maxConnections = 128;

  const SHUTDOWN_TIMEOUT_MS = 10_000;
  let shutdownStarted = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shutdownStarted) return;
    shutdownStarted = true;
    shuttingDown = true;
    if(deliveryTimer)clearInterval(deliveryTimer);
    console.info(`[Kapitech AMS] Received ${signal}; waiting for in-flight requests and audit writes.`);

    const forceExitTimer = setTimeout(() => {
      console.error('[Kapitech AMS] Graceful shutdown timed out.');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExitTimer.unref();

    try {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
      if (getDataSourceMode() === 'postgres') {
        await flushAuditLogWrites();
        await closePostgresPool();
      }
      clearTimeout(forceExitTimer);
      process.exit(0);
    } catch (error) {
      clearTimeout(forceExitTimer);
      console.error('[Kapitech AMS] Graceful shutdown failed:', error);
      process.exit(1);
    }
  };

  process.once('SIGTERM', () => { void shutdown('SIGTERM'); });
  process.once('SIGINT', () => { void shutdown('SIGINT'); });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
