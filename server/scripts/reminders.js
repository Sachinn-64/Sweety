import { createPool } from '../src/db.js';
import { startReminders } from '../src/reminders.js';

const pool = createPool();
const timeZone = process.env.APP_TIME_ZONE ?? 'Asia/Kolkata';
const { close } = await startReminders({ pool, url: process.env.REDIS_URL, timeZone });
console.log(`Daily reading reminders scheduled for 00:05 (${timeZone}).`);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  try {
    await close();
  } finally {
    await pool.end();
  }
}

process.on('SIGINT', stop);
process.on('SIGTERM', stop);
