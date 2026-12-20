import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { SLOTS } from '../../shared/slots.js';
import { createCalendar } from './dates.js';

export const reminderScheduler = 'daily-reminders';
const queueName = 'reminders';

export function createReminderProcessor(pool, { timeZone, log = console.log }) {
  const dayInZone = createCalendar(timeZone);

  return async (job) => {
    const scheduledDate = dayInZone(new Date(job.opts.prevMillis ?? job.timestamp));
    const previousDay = new Date(scheduledDate + 'T00:00:00Z');
    previousDay.setUTCDate(previousDay.getUTCDate() - 1);
    const date = previousDay.toISOString().slice(0, 10);
    const { rows } = await pool.query(
      `SELECT users.id, count(readings.id)::int AS count
       FROM users LEFT JOIN readings ON readings.user_id = users.id AND readings.date = $1
       WHERE users.role = 'patient'
       GROUP BY users.id HAVING count(readings.id) < $2 ORDER BY users.id`,
      [date, SLOTS.length],
    );
    for (const { id, count } of rows) {
      log(`Glucose reminder | patient ${id} | ${date} | ${count}/${SLOTS.length} readings`);
    }
    return rows.length;
  };
}

export async function startReminders({ pool, url, timeZone, prefix = 'sweety:jobs', log, onError = console.error }) {
  if (!url) throw new Error('REDIS_URL is required for the reminder worker.');
  const connection = new Redis(url, { maxRetriesPerRequest: null });
  connection.on('error', onError);
  const queue = new Queue(queueName, { connection, prefix });
  queue.on('error', onError);
  let worker;

  async function close() {
    try {
      await Promise.all([worker?.close(), queue.close()]);
    } finally {
      connection.disconnect();
    }
  }

  try {
    await queue.upsertJobScheduler(reminderScheduler, { pattern: '0 5 0 * * *', tz: timeZone }, {
      name: reminderScheduler,
      opts: { attempts: 3, backoff: { type: 'exponential', delay: 1000 }, removeOnComplete: 30, removeOnFail: 30 },
    });
    worker = new Worker(queueName, createReminderProcessor(pool, { timeZone, log }), { connection, prefix });
    worker.on('error', onError);
    worker.on('failed', (job, error) => onError(`Reminder job ${job?.id} failed`, error));
    await worker.waitUntilReady();
    return { queue, close };
  } catch (error) {
    await close();
    throw error;
  }
}
