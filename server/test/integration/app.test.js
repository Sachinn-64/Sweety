import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { QueueEvents } from 'bullmq';
import Redis from 'ioredis';
import { createApp } from '../../src/app.js';
import { createPool } from '../../src/db.js';
import { connectReportCache } from '../../src/report-cache.js';
import { reminderScheduler, startReminders } from '../../src/reminders.js';
import { setDoctorAssignment } from '../../scripts/doctor.js';
import { migrate } from '../../scripts/migrate.js';

const schema = 'sweety_test_' + randomBytes(8).toString('hex');
let admin;
let pool;
let server;
let url;
let cache;
const redisUrl = process.env.REDIS_URL;

before(async () => {
  admin = createPool();
  await admin.query(`CREATE SCHEMA ${schema}`);
  const scopedUrl = new URL(process.env.DATABASE_URL);
  scopedUrl.searchParams.set('options', `-c search_path=${schema}`);
  pool = createPool(scopedUrl.toString());
  await migrate(pool);
  cache = connectReportCache(redisUrl);
  if (cache && cache.status !== 'ready') await once(cache, 'ready');
  server = createApp({ pool, reportCache: cache, secureCookies: false }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  url = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  cache?.disconnect();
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
  assert.deepEqual(Object.keys(registered.body.user).sort(), ['email', 'id', 'name', 'role']);
  assert.equal(registered.body.user.role, 'patient');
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
  assert.deepEqual(report.trends, {
    monthToDate: [
      { date: '2026-10-01', slot: 'morning', value: 101 },
      { date: '2026-10-15', slot: 'morning', value: 100 },
      { date: '2026-10-15', slot: 'after_dinner', value: 144 },
    ],
    monthly: [
      { date: '2026-09-01', slot: 'morning', value: 90 },
      { date: '2026-09-30', slot: 'morning', value: 130 },
    ],
  });
  const empty = await request('/reports?date=2026-10-15', { cookie: other });
  assert.deepEqual(empty.body.daily.readings, []);
  assert.equal(empty.body.monthToDate.count, 0);
  assert.equal(empty.body.monthly.average, null);
  assert.deepEqual(empty.body.trends, { monthToDate: [], monthly: [] });
});

test('paginates readings by date and slot, with date filtering and isolated accounts', async () => {
  const cookie = await registerAndLogin('Pagination');
  const other = await registerAndLogin('OtherPage');
  const recent = '2026-10-15';
  const older = '2026-10-12';
  for (const [date, slot, session] of [
    [recent, 'after_dinner', cookie], [older, 'morning', cookie],
    [recent, 'morning', cookie], [recent, 'after_lunch', other],
  ]) {
    assert.equal((await request('/readings', { method: 'POST', cookie: session, data: { date, slot, value: 120 } })).status, 201);
  }

  const first = await request('/readings?limit=2', { cookie });
  assert.deepEqual(first.body.pagination, { page: 1, limit: 2, hasNext: true });
  assert.deepEqual(first.body.readings.map(({ slot }) => slot), ['morning', 'after_dinner']);
  const second = await request('/readings?page=2&limit=2', { cookie });
  assert.deepEqual(second.body.pagination, { page: 2, limit: 2, hasNext: false });
  assert.equal(second.body.readings[0].date, older);
  const empty = await request(`/readings?date=${recent}&page=2`, { cookie });
  assert.deepEqual(empty.body, { readings: [], pagination: { page: 2, limit: 20, hasNext: false } });
  const filtered = await request(`/readings?date=${recent}&page=1&limit=1`, { cookie });
  assert.equal(filtered.body.readings[0].slot, 'morning');
  assert.equal(filtered.body.pagination.hasNext, true);
  const unpaged = await request('/readings', { cookie });
  assert.deepEqual(unpaged.body, { readings: [...first.body.readings, ...second.body.readings] });
  for (const query of ['page=0', 'page=1.5', 'page=1&page=2', 'page=2147483648', 'limit=101', 'limit=']) {
    assert.equal((await request('/readings?' + query, { cookie })).status, 400);
  }
});

test('doctors can only view current assignments and registration cannot grant the doctor role', async () => {
  const doctor = await registerAndLogin('Doctor');
  const patient = await registerAndLogin('DoctorPatient');
  const outsider = await registerAndLogin('OutsidePatient');
  const { id: patientId } = (await request('/auth/me', { cookie: patient })).body.user;
  const { id: outsiderId } = (await request('/auth/me', { cookie: outsider })).body.user;
  const path = (id) => `/doctor/patients/${id}/reports?date=2026-10-15`;

  const attemptedRole = await request('/auth/register', { method: 'POST', data: { ...account('RoleRequest'), role: 'doctor' } });
  assert.equal(attemptedRole.body.user.role, 'patient');
  assert.equal((await request('/doctor/patients')).status, 401);
  assert.equal((await request('/doctor/patients', { cookie: doctor })).status, 403);
  for (const [cookie, value] of [[patient, 89], [outsider, 400]]) {
    assert.equal((await request('/readings', {
      method: 'POST', cookie, data: { date: '2026-10-15', slot: 'morning', value },
    })).status, 201);
  }
  await setDoctorAssignment(pool, 'assign', account('Doctor').email, account('DoctorPatient').email);
  await setDoctorAssignment(pool, 'assign', account('Doctor').email, account('DoctorPatient').email);
  const { user: doctorProfile } = (await request('/auth/me', { cookie: doctor })).body;
  assert.equal(doctorProfile.role, 'doctor');
  await assert.rejects(
    pool.query("INSERT INTO readings (user_id, date, slot, value) VALUES ($1, '2026-10-15', 'morning', 100)", [doctorProfile.id]),
    { constraint: 'readings_patient_role_check' },
  );
  assert.deepEqual((await request('/doctor/patients', { cookie: doctor })).body.patients.map(({ id }) => id), [patientId]);
  assert.equal((await request(path(patientId), { cookie: doctor })).body.daily.average, 89);
  await request('/reports?date=2026-10-15', { cookie: outsider });
  assert.equal((await request(path(outsiderId), { cookie: doctor })).status, 404);
  assert.equal((await request(path(patientId), { cookie: outsider })).status, 403);
  assert.equal((await request('/reports', { cookie: doctor })).status, 403);
  assert.equal((await request('/readings', { method: 'POST', cookie: doctor })).status, 403);
  assert.equal((await request('/readings/1', { method: 'DELETE', cookie: doctor })).status, 403);

  await setDoctorAssignment(pool, 'revoke', account('Doctor').email, account('DoctorPatient').email);
  assert.equal((await request(path(patientId), { cookie: doctor })).status, 404);
  assert.deepEqual((await request('/doctor/patients', { cookie: doctor })).body.patients, []);
});

test('Redis caches reports, invalidates them on changes, and falls back when unavailable', { skip: !redisUrl }, async (t) => {
  const cookie = await registerAndLogin('CachePatient');
  const { id } = (await request('/auth/me', { cookie })).body.user;
  const date = '2026-10-15';
  const read = (anchor = date) => request('/reports?date=' + anchor, { cookie });
  const key = async () => {
    const { rows: [user] } = await pool.query('SELECT report_revision FROM users WHERE id = $1', [id]);
    return `sweety:report:v1:${user.report_revision}:${date}`;
  };

  await read();
  await read('2026-11-01');
  const emptyKey = await key();
  assert.equal(JSON.parse(await cache.get(emptyKey)).daily.count, 0);
  assert.ok(await cache.ttl(emptyKey) > 0);
  const added = await request('/readings', { method: 'POST', cookie, data: { date, slot: 'morning', value: 100 } });
  const path = '/readings/' + added.body.reading.id;
  assert.notEqual(await key(), emptyKey);
  assert.equal((await read()).body.daily.average, 100);
  assert.equal((await read('2026-11-01')).body.monthly.average, 100);

  assert.equal((await request(path, {
    method: 'PUT', cookie, data: { date: '2026-09-30', slot: 'morning', value: 160 },
  })).status, 200);
  assert.equal((await read()).body.daily.count, 0);
  assert.equal((await read()).body.monthly.average, 160);
  assert.equal((await read('2026-11-01')).body.monthly.count, 0);
  assert.equal((await request(path, { method: 'DELETE', cookie })).status, 204);
  assert.equal((await read()).body.monthly.count, 0);

  const get = t.mock.method(cache, 'get', async () => { throw new Error('Redis unavailable'); });
  const uncached = await read();
  assert.equal(uncached.status, 200);
  assert.equal(uncached.body.daily.count, 0);
  assert.equal(get.mock.callCount(), 1);
});

test('BullMQ schedules a daily check and logs only patients with incomplete prior-day readings', { skip: !redisUrl, timeout: 15000 }, async () => {
  const incomplete = await registerAndLogin('Incomplete');
  const zero = await registerAndLogin('ZeroReadings');
  const full = await registerAndLogin('Full');
  const doctor = await registerAndLogin('ReminderDoctor');
  await setDoctorAssignment(pool, 'assign', account('ReminderDoctor').email, account('Incomplete').email);
  const userId = async (cookie) => (await request('/auth/me', { cookie })).body.user.id;
  for (const [cookie, slots] of [
    [incomplete, ['morning']], [full, ['morning', 'after_breakfast', 'after_lunch', 'after_dinner']],
  ]) {
    for (const slot of slots) {
      assert.equal((await request('/readings', {
        method: 'POST', cookie, data: { date: '2026-07-02', slot, value: 120 },
      })).status, 201);
    }
  }

  const eventsConnection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const prefix = `sweety:${schema}`;
  const events = new QueueEvents('reminders', { connection: eventsConnection, prefix });
  let reminders;
  try {
    const messages = [];
    reminders = await startReminders({ pool, url: redisUrl, timeZone: 'Asia/Kolkata', prefix, log: (line) => messages.push(line) });
    const scheduler = await reminders.queue.getJobScheduler(reminderScheduler);
    assert.equal(scheduler.pattern, '0 5 0 * * *');
    assert.equal(scheduler.tz, 'Asia/Kolkata');
    // 00:05 on July 3 in Kolkata is still July 2 in UTC.
    const job = await reminders.queue.add('integration-check', {}, { timestamp: Date.parse('2026-07-02T18:35:00Z') });
    assert.equal(await job.waitUntilFinished(events, 8000), messages.length);
    assert.ok(messages.includes(`Glucose reminder | patient ${await userId(incomplete)} | 2026-07-02 | 1/4 readings`));
    assert.ok(messages.includes(`Glucose reminder | patient ${await userId(zero)} | 2026-07-02 | 0/4 readings`));
    for (const excluded of [await userId(full), await userId(doctor)]) {
      assert.ok(!messages.some((message) => message.includes(`patient ${excluded} |`)));
    }
  } finally {
    try {
      await reminders?.queue.obliterate();
    } finally {
      await Promise.all([events.close(), reminders?.close()]);
      eventsConnection.disconnect();
    }
  }
});
