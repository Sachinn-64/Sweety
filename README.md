# Sweety

Sweety is a blood glucose journal built with React, Express, and PostgreSQL. Patients can log one reading in each of four daily slots and review daily, month-to-date, and previous-month reports. Doctors can review reports for their assigned patients.

## Run with Docker Compose

```sh
docker compose up -d --build --wait
docker compose exec app node server/scripts/seed.js
```

Open [localhost:3000](http://localhost:3000) and log in as **demo@sweety.test** with password **SweetyDemo123**. The stack starts the built React app and Express API, PostgreSQL 17, Redis, and the reminder worker. The app applies database migrations on startup. Set `SWEETY_PORT` in `.env` to change the host port.

## Run locally

Use Node.js 20.19+, pnpm 9, and Docker Compose (or an existing PostgreSQL instance).

```sh
pnpm install
cp .env.example .env
docker compose up -d --wait postgres
pnpm db:migrate
pnpm db:seed
```

If you use an existing PostgreSQL instance (13 or later), create a database and set `DATABASE_URL` in `.env` before running migrations. The Compose configuration binds its database to localhost on port 5432.

Start the API and the Vite dev server in separate terminals.

```sh
pnpm dev:server
pnpm dev:client
```

Open [localhost:5173](http://localhost:5173). Vite proxies API requests to the Express port configured in `.env`. To run the built app from Express, run `pnpm build` followed by `pnpm start` and open [localhost:3000](http://localhost:3000).

The seed script creates the local demo account **demo@sweety.test** with password **SweetyDemo123**, and inserts sample readings for today and the previous month. Use these credentials only for local demos.

To enable report caching and reminders during local development, run `docker compose up -d --wait redis`, set `REDIS_URL=redis://127.0.0.1:6379` in `.env`, restart the API, and run `pnpm reminders:worker` in a separate terminal.

## Assessment bonuses

| Feature | How it works |
| --- | --- |
| Reading pagination | `GET /api/readings?page=1&limit=20` returns `{ readings, pagination: { page, limit, hasNext } }`. Supplying either pagination parameter opts in. Page defaults to 1 and limit to 20, with a maximum limit of 100. The optional date filter applies before pagination. Results are ordered newest date first and then by daily slot. |
| Monthly line chart | The journal and doctor view chart individual readings in date and slot order. Select **Month to date** or **Previous month** under **Chart period**. **View chart readings** exposes the same values as a table. |
| Docker Compose | One command starts Express with the built React client, PostgreSQL, Redis, and the reminder worker. |
| Reading form tests | React Testing Library covers creation, editing, field errors, saving progress, and expired sessions. Run `pnpm test:frontend`. |
| Redis report cache | Reports are cached for five minutes against the patient's current reading revision. A committed add, edit, or delete immediately invalidates that patient's cached report dates. Superseded keys expire automatically. Reports fall back to PostgreSQL when Redis is unavailable. |
| BullMQ reminders | The worker runs daily at 00:05 in `APP_TIME_ZONE`. It logs a patient ID, date, and reading count for each patient who recorded fewer than four readings on the previous calendar day. View those logs with `docker compose logs worker`. |
| Doctor access | An operator assigns patients to a dedicated doctor account. Doctors can open their assigned patients' daily and monthly reports in a read-only view. |

### Assign a patient to a doctor

Register an account for the doctor through the app, then run the assignment command with that account and an existing patient. The first assignment promotes the dedicated account to the doctor role. Use a dedicated account without patient readings or an existing assignment as a patient.

```sh
pnpm doctor:access assign doctor@sweety.test demo@sweety.test
# With the Docker Compose stack
docker compose exec app node server/scripts/doctor.js assign doctor@sweety.test demo@sweety.test
```

Sign in as the doctor to open **Patient reports**. Replace `assign` with `revoke` to remove the assignment.

## Screenshots

[Login](docs/screenshots/login.png) · [Desktop journal](docs/screenshots/journal.png) · [Mobile journal](docs/screenshots/journal-mobile.png)

### Glucose trend

![Previous-month glucose line chart with sample readings](docs/screenshots/glucose-chart.png)

### Doctor reports

![Doctor dashboard showing an assigned patient's read-only reports](docs/screenshots/doctor-reports.png)

## Tests

```sh
pnpm test
pnpm test:frontend
pnpm test:integration
pnpm build
```

The unit tests cover date validation, report date ranges, and rounding. Integration tests start Express on an ephemeral port and use a temporary schema in the PostgreSQL database configured in `.env`. The test role needs permission to create schemas. The suite checks authentication, validation, concurrent slot conflicts, account isolation, pagination, report ranges and chart data, and doctor assignment and revocation. Set `REDIS_URL` to also run the cache and BullMQ integration cases.

## API

The API uses JSON and a session cookie. Send `Content-Type: application/json` with write requests, including logout and delete.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Check that the API can reach PostgreSQL |
| POST | `/api/auth/register` | Register with `name`, `email`, and `password` |
| POST | `/api/auth/login` | Log in with `email` and `password` |
| GET | `/api/auth/me` | Get the signed-in user's profile |
| POST | `/api/auth/logout` | End the current session |
| GET | `/api/readings?date=YYYY-MM-DD&page=1&limit=20` | List the patient's readings with optional date filtering and pagination |
| POST | `/api/readings` | Add a reading |
| PUT | `/api/readings/:id` | Replace a reading with a new date, slot, and value |
| DELETE | `/api/readings/:id` | Delete a reading |
| GET | `/api/reports?date=YYYY-MM-DD` | Get the patient's three reports and chart data, anchored to the given date or today |
| GET | `/api/doctor/patients` | List the doctor's currently assigned patients |
| GET | `/api/doctor/patients/:id/reports?date=YYYY-MM-DD` | Get an assigned patient's reports and chart data |

Reading writes accept `date` in `YYYY-MM-DD` format, a `slot` of `morning`, `after_breakfast`, `after_lunch`, or `after_dinner`, and a whole-number `value` from 40 to 600 mg/dl.

## Notes

- Sweety uses one calendar time zone, configured with `APP_TIME_ZONE` and defaulting to `Asia/Kolkata`. The selected report date anchors all three reports. Month-to-date includes that day, and the previous-month report covers the full calendar month immediately before it.
- The database enforces the four-reading limit through four valid slots and one unique reading per user, date, and slot. The UI shows the daily-limit message when adding to a full day and the slot-conflict message when a slot is taken on a day with room.
- Sessions last seven days. The browser receives an HTTP-only cookie, and PostgreSQL stores its token hash. Set `COOKIE_SECURE=true` for an HTTPS deployment.
- Reminder jobs write to application logs. A job retry can repeat a log line after a partial failure.
- With more time, I would add password recovery, login rate limiting, and periodic cleanup of expired sessions.
