import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { createApp } from '../../src/app.js';
import { createPool } from '../../src/db.js';
import { migrate } from '../../scripts/migrate.js';

const schema = 'sweety_test_' + randomBytes(8).toString('hex');
let admin;
let pool;
let server;
let url;

before(async () => {
  admin = createPool();
  await admin.query(`CREATE SCHEMA ${schema}`);
  const scopedUrl = new URL(process.env.DATABASE_URL);
  scopedUrl.searchParams.set('options', `-c search_path=${schema}`);
  pool = createPool(scopedUrl.toString());
  await migrate(pool);
  server = createApp({ pool, secureCookies: false }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  url = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (pool) await pool.end();
  if (admin) {
    try {
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    } finally {
      await admin.end();
    }
  }
});

async function request(path, { method = 'GET', data, cookie } = {}) {
  const headers = method === 'GET' ? {} : { 'Content-Type': 'application/json' };
  if (cookie) headers.Cookie = cookie;
  const response = await fetch(url + path, { method, headers, body: JSON.stringify(data ?? (method === 'GET' ? undefined : {})) });
  const body = response.status === 204 ? null : await response.json();
  return { status: response.status, body, setCookie: response.headers.get('set-cookie') };
}

const password = 'assessment-password';
const account = (name) => ({ name, email: `${name.toLowerCase()}@sweety.test`, password });

async function registerAndLogin(name) {
  const data = account(name);
  assert.equal((await request('/auth/register', { method: 'POST', data })).status, 201);
  const result = await request('/auth/login', { method: 'POST', data });
  assert.equal(result.status, 200);
  return result.setCookie.split(';')[0];
}

test('registration hashes passwords and login and logout manage the session', async () => {
  const data = account('Alex');
  const registered = await request('/auth/register', { method: 'POST', data });
  assert.equal(registered.status, 201);
  assert.deepEqual(Object.keys(registered.body.user).sort(), ['email', 'id', 'name']);
  const { rows: [stored] } = await pool.query('SELECT password_hash FROM users WHERE email = $1', [data.email]);
  assert.match(stored.password_hash, /^\$2[ab]\$/);
  assert.equal((await request('/auth/register', { method: 'POST', data })).status, 409);
  assert.equal((await request('/auth/login', { method: 'POST', data: { ...data, password: 'incorrect-password' } })).status, 401);

  const result = await request('/auth/login', { method: 'POST', data });
  assert.equal(result.status, 200);
  assert.match(result.setCookie, /HttpOnly/);
  assert.match(result.setCookie, /SameSite=Lax/);
  const cookie = result.setCookie.split(';')[0];
  assert.equal((await request('/auth/me', { cookie })).body.user.email, data.email);
  assert.equal((await request('/auth/logout', { method: 'POST', cookie })).status, 204);
  assert.equal((await request('/auth/me', { cookie })).status, 401);
});

test('enforces reading validation, slot uniqueness, and ownership on writes and reads', async () => {
  const cookie = await registerAndLogin('Morgan');
  const other = await registerAndLogin('Riley');
  const date = '2026-10-15';
  const add = (data, session = cookie) => request('/readings', { method: 'POST', data, cookie: session });
  const morning = { date, slot: 'morning', value: 40 };

  assert.equal((await request('/readings')).status, 401);
  assert.equal((await add({ ...morning, value: '' })).body.message, 'Please enter a glucose value.');
  for (const value of [39, 601, 103.5, true]) assert.equal((await add({ ...morning, value })).status, 400);
  assert.equal((await add({ ...morning, date: '9999-12-31' })).body.message, 'Date cannot be in the future.');
  assert.equal((await add({ ...morning, slot: 'bedtime' })).status, 400);

  const first = await add(morning);
  assert.equal(first.status, 201);
  const path = `/readings/${first.body.reading.id}`;
  const lunch = { date, slot: 'after_lunch', value: 600 };
  const concurrent = await Promise.all([add(lunch), add(lunch)]);
  assert.deepEqual(concurrent.map(({ status }) => status).sort(), [201, 409]);
  assert.match(concurrent.find(({ status }) => status === 409).body.message, /After lunch/);
  assert.equal((await add({ date, slot: 'after_dinner', value: 112 })).status, 201);
  assert.equal((await add({ date, slot: 'after_breakfast', value: 125 })).status, 201);
  assert.equal((await add(morning)).body.message, 'You can add only 4 readings per day.');
  assert.equal((await add(lunch, other)).status, 201);

  const update = (data, session = cookie) => request(path, { method: 'PUT', cookie: session, data });
  assert.equal((await update(lunch)).status, 409);
  const moved = { ...morning, date: '2026-10-14', value: 44 };
  assert.equal((await update(moved, other)).status, 404);
  assert.equal((await update(moved)).body.reading.date, moved.date);
  assert.equal((await request(path, { method: 'DELETE', cookie: other })).status, 404);
  assert.equal((await request(path, { method: 'DELETE', cookie })).status, 204);
  assert.equal((await request('/readings?date=' + date, { cookie })).body.readings.length, 3);
  assert.equal((await request('/readings', { cookie: other })).body.readings.length, 1);
});

test('reports include the correct day, month range, and user, with friendly empty data', async () => {
  const cookie = await registerAndLogin('Taylor');
  const other = await registerAndLogin('Casey');
  const samples = [
    ['2026-08-31', 'morning', 500],
    ['2026-09-01', 'morning', 90],
    ['2026-09-30', 'morning', 130],
    ['2026-10-01', 'morning', 101],
    ['2026-10-15', 'after_dinner', 144],
    ['2026-10-15', 'morning', 100],
    ['2026-10-16', 'morning', 400],
  ];
  for (const [date, slot, value] of samples) {
    assert.equal((await request('/readings', { method: 'POST', cookie, data: { date, slot, value } })).status, 201);
  }
  const { body: report, status } = await request('/reports?date=2026-10-15', { cookie });
  assert.equal(status, 200);
  const { readings, ...daily } = report.daily;
  assert.deepEqual(readings.map(({ slot }) => slot), ['morning', 'after_dinner']);
  assert.deepEqual(daily, {
    start: '2026-10-15', end: '2026-10-15', count: 2, highest: 144, lowest: 100, average: 122,
  });
  assert.deepEqual(report.monthToDate, {
    start: '2026-10-01', end: '2026-10-15', count: 3, highest: 144, lowest: 100, average: 115,
  });
  assert.deepEqual(report.monthly, {
    start: '2026-09-01', end: '2026-09-30', count: 2, highest: 130, lowest: 90, average: 110,
  });
  const empty = await request('/reports?date=2026-10-15', { cookie: other });
  assert.deepEqual(empty.body.daily.readings, []);
  assert.equal(empty.body.monthToDate.count, 0);
  assert.equal(empty.body.monthly.average, null);
});
