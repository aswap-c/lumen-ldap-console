import { existsSync } from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { store } from './audit.js';
import { config } from './config.js';
import { AppError } from './errors.js';
import { sweepExpiredPasswordPolicies } from './ldap.js';
import { apiRouter, logFailedOperation } from './routes.js';

const app = express();
app.disable('x-powered-by');
app.set('etag', false);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.use(express.json({ limit: '256kb' }));
app.use(cookieParser());

app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use('/api', apiRouter);

// ---- Static SPA hosting (production) --------------------------------------
const indexFile = path.join(config.webDist, 'index.html');
if (existsSync(indexFile)) {
  app.use(
    express.static(config.webDist, {
      index: false,
      etag: false,
      setHeaders(res, filePath) {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }),
  );
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    if (req.path.startsWith('/api')) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexFile);
  });
} else {
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) {
      next();
      return;
    }
    res
      .status(503)
      .type('text/plain; charset=utf-8')
      .send('Lumen 前端尚未构建。请在 web/ 下执行 npm run build，或使用 Vite 开发服务器。');
  });
}

// ---- Error handling -------------------------------------------------------
app.use((req, _res, next) => {
  next(new AppError(404, 'NOT_FOUND', `页面不存在：${req.method} ${req.originalUrl}`));
});

app.use((error: unknown, req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return;
  try {
    if (req.originalUrl.startsWith('/api/')) logFailedOperation(req, error);
  } catch (auditError) {
    console.error('[audit] failed to record operation failure', auditError);
  }
  if (error instanceof AppError) {
    const payload: Record<string, unknown> = {
      code: error.code,
      message: error.message,
    };
    if (error.details !== undefined) payload.details = error.details;
    res.status(error.status).json({ error: payload });
    return;
  }
  const maybe = error as { type?: string; status?: number; message?: string };
  if (maybe?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'INVALID_JSON', message: '请求体不是合法的 JSON' } });
    return;
  }
  if (maybe?.type === 'entity.too.large' || maybe?.status === 413) {
    res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: '请求体过大' } });
    return;
  }
  console.error(`[error] ${req.method} ${req.originalUrl}`, error);
  res.status(500).json({ error: { code: 'INTERNAL', message: '服务器内部错误，请稍后重试' } });
});

const server = app.listen(config.port, config.host, () => {
  const d = config.defaultConnection;
  console.log(`[lumen] listening on http://${config.host}:${config.port}`);
  console.log(`[lumen] mode=manual-ldap default=${d.url} base=${d.baseDn}`);
  console.log(`[lumen] webDist=${config.webDist} audit=${config.auditFile} events=${store.count()}`);
  // Mark expired passwords as "must change" for LDAP-side gates (e.g. Jenkins
  // user filter). Runs only when a policy service account is configured.
  const sweep = () => {
    void sweepExpiredPasswordPolicies()
      .then((result) => {
        if (result.marked > 0) console.log(`[password-policy] marked ${result.marked} expired account(s) for password change`);
      })
      .catch((error) => console.warn('[password-policy] sweep error', error));
  };
  setTimeout(sweep, 2500).unref?.();
  const sweepTimer = setInterval(sweep, config.passwordSweepMinutes * 60 * 1000);
  sweepTimer.unref?.();
});

server.on('error', (error) => {
  console.error('[lumen] server error', error);
  process.exitCode = 1;
});

function shutdown(signal: string): void {
  console.log(`[lumen] ${signal} received, shutting down`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
