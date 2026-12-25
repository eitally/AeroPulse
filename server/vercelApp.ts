import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  apiRouter,
  csrfOriginCheckMiddleware,
  securityHeadersMiddleware,
} from './apiRouter.ts';
import {
  captureServerException,
  extractRequestId,
  requestObservabilityMiddleware,
} from './observability.ts';
import { founderGtmRouter } from './routers/founderGtmRouter.ts';
import { ogPreviewRouter } from './routers/ogPreviewRouter.ts';
import { strava64BitJsonReviver } from './stravaIdUtils.ts';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(requestObservabilityMiddleware);
app.use((req: Request, res: Response, next: NextFunction) => {
  res.locals.__mrSecurityHeadersApplied = true;
  securityHeadersMiddleware(req, res, next);
});
app.use(csrfOriginCheckMiddleware);
app.use(
  express.json({
    limit: '2mb',
    reviver: strava64BitJsonReviver as (key: string, value: unknown) => unknown,
    verify: (req, _res, buf) => {
      (req as { rawBody?: Buffer }).rawBody = buf;
    },
  })
);
app.use(apiRouter);
app.use(founderGtmRouter);
app.use(ogPreviewRouter);
app.use(async (err: unknown, req: Request, res: Response, _next: NextFunction) => {
  const statusCode =
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 500;
  const requestId =
    typeof res.locals?.requestId === 'string' ? res.locals.requestId : extractRequestId(req);
  await captureServerException(err, {
    scope: 'vercel-app-error',
    method: req.method,
    path: req.path,
    statusCode,
    requestId,
  }).catch(() => undefined);
  if (res.headersSent) return;
  const message =
    statusCode >= 500
      ? 'Internal server error.'
      : err instanceof Error
        ? err.message
        : 'Bad request.';
  res.status(statusCode).json({ ok: false, error: message, requestId });
});

export default app;
