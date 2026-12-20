import { createApp } from './app.js';
import { createPool } from './db.js';
import { connectReportCache } from './report-cache.js';

const port = process.env.PORT || 3000;
const pool = createPool();
const reportCache = connectReportCache(process.env.REDIS_URL);
const server = createApp({ pool, reportCache }).listen(port, () => {
  console.log(`Sweety API running on http://localhost:${port}`);
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => {
    reportCache?.disconnect();
    return pool.end();
  }));
}
