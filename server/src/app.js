import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createAuth, requireRole } from './auth.js';
import { createCalendar } from './dates.js';
import { createDoctorRouter } from './doctor.js';
import { errorHandler, HttpError } from './errors.js';
import { createReadingsRouter } from './readings.js';
import { createReportHandler } from './reports.js';

const clientDirectory = fileURLToPath(new URL('../../client/dist/', import.meta.url));

export function createApp({
  pool,
  reportCache,
  timeZone = process.env.APP_TIME_ZONE ?? 'Asia/Kolkata',
  secureCookies = process.env.COOKIE_SECURE === 'true',
}) {
  const app = express();
  const today = createCalendar(timeZone);
  const auth = createAuth(pool, secureCookies);

  app.disable('x-powered-by');
  app.use('/api', (request, response, next) => {
    response.set('Cache-Control', 'no-store');
    if (['POST', 'PUT', 'DELETE'].includes(request.method) && !request.is('application/json')) {
      throw new HttpError(415, 'Send requests as application/json.');
    }
    next();
  });
  app.use('/api', express.json({ limit: '16kb' }));
  app.get('/api/health', async (_request, response) => {
    await pool.query('SELECT 1');
    response.json({ status: 'ok' });
  });
  app.use('/api/auth', auth.routes);
  app.use('/api/readings', auth.requireUser, requireRole('patient'), createReadingsRouter(pool, today));
  app.get('/api/reports', auth.requireUser, requireRole('patient'), createReportHandler(pool, today, reportCache));
  app.use('/api/doctor', auth.requireUser, requireRole('doctor'), createDoctorRouter(pool, today, reportCache));
  app.use('/api', (_request, response) => {
    response.status(404).json({ message: 'Endpoint not found.' });
  });
  if (existsSync(clientDirectory)) app.use(express.static(clientDirectory));
  app.use(errorHandler);
  return app;
}
