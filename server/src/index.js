import { createApp } from './app.js';
import { createPool } from './db.js';

const port = process.env.PORT || 3000;
const pool = createPool();
const server = createApp({ pool }).listen(port, () => {
  console.log(`Sweety API running on http://localhost:${port}`);
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => pool.end()));
}
