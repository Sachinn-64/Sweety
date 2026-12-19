import bcrypt from 'bcrypt';
import { createCalendar } from '../src/dates.js';
import { createPool } from '../src/db.js';

const email = 'demo@sweety.test';
const password = 'SweetyDemo123';
const today = createCalendar(process.env.APP_TIME_ZONE ?? 'Asia/Kolkata')();

function sampleDates(date) {
  const current = new Date(date + 'T00:00:00Z');
  const earlier = new Date(current);
  earlier.setUTCDate(Math.max(1, current.getUTCDate() - 3));
  const previous = new Date(current);
  previous.setUTCDate(0);
  return [current, earlier, previous].map((day) => day.toISOString().slice(0, 10));
}

const [current, earlier, previous] = sampleDates(today);
const samples = [
  [current, 'morning', 96],
  [current, 'after_breakfast', 137],
  [current, 'after_lunch', 121],
  [earlier, 'after_dinner', 118],
  [previous, 'morning', 102],
  [previous, 'after_breakfast', 144],
  [previous, 'after_dinner', 128],
];

const pool = createPool();

try {
  const hash = await bcrypt.hash(password, 12);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const created = await client.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id`,
      ['Jamie', email, hash],
    );
    let account = created.rows[0];
    if (!account) {
      const existing = await client.query('SELECT id, password_hash FROM users WHERE email = $1', [email]);
      account = existing.rows[0];
      if (!account || !(await bcrypt.compare(password, account.password_hash))) {
        throw new Error('The demo email is already in use with a different password.');
      }
    }

    for (const [date, slot, value] of samples) {
      await client.query(
        `INSERT INTO readings (user_id, date, slot, value) VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, date, slot) DO NOTHING`,
        [account.id, date, slot, value],
      );
    }
    await client.query('COMMIT');
    console.log(`Demo login: ${email} / ${password}`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
