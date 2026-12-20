# Sweety

Sweety is a blood glucose journal built with React, Express, and PostgreSQL. Each account can log one reading in each of four daily slots and review daily, month-to-date, and previous-month reports.

## Run locally

Use Node.js 20.19+, pnpm 9, and Docker Compose (or an existing PostgreSQL instance).

```sh
pnpm install
cp .env.example .env
docker compose up -d --wait postgres
pnpm db:migrate
pnpm db:seed
```

If you use an existing PostgreSQL instance, create a database and set `DATABASE_URL` in `.env` before running migrations. The Compose configuration binds its database to localhost on port 5432.

Start the API and the Vite dev server in separate terminals.

```sh
pnpm dev:server
pnpm dev:client
```

Open [localhost:5173](http://localhost:5173). Vite proxies API requests to the Express port configured in `.env`. To run the built app from Express, run `pnpm build` followed by `pnpm start` and open [localhost:3000](http://localhost:3000).

The seed script creates the local demo account **demo@sweety.test** with password **SweetyDemo123**, and inserts sample readings for today and the previous month. Use these credentials only for local demos.

## Screenshots

[Login](docs/screenshots/login.png) · [Desktop journal](docs/screenshots/journal.png) · [Mobile journal](docs/screenshots/journal-mobile.png)

## Tests

```sh
pnpm test
pnpm test:integration
pnpm build
```

The unit tests cover date validation, report date ranges, and rounding. The integration tests start Express on an ephemeral port and use a temporary schema in the PostgreSQL database configured in `.env`. The test role needs permission to create schemas. The tests exercise authentication, reading validation, concurrent slot conflicts, account isolation, and all three reports.

## API

The API uses JSON and a session cookie. Send `Content-Type: application/json` with write requests, including logout and delete.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Check that the API can reach PostgreSQL |
| POST | `/api/auth/register` | Register with `name`, `email`, and `password` |
| POST | `/api/auth/login` | Log in with `email` and `password` |
| GET | `/api/auth/me` | Get the signed-in user's profile |
| POST | `/api/auth/logout` | End the current session |
| GET | `/api/readings?date=YYYY-MM-DD` | List the user's readings, optionally filtered by date |
| POST | `/api/readings` | Add a reading |
| PUT | `/api/readings/:id` | Replace a reading with a new date, slot, and value |
| DELETE | `/api/readings/:id` | Delete a reading |
| GET | `/api/reports?date=YYYY-MM-DD` | Get the three reports anchored to the given date, defaulting to today |

Reading writes accept `date` in `YYYY-MM-DD` format, a `slot` of `morning`, `after_breakfast`, `after_lunch`, or `after_dinner`, and a whole-number `value` from 40 to 600 mg/dl.

## Notes

- Sweety uses one calendar time zone, configured with `APP_TIME_ZONE` and defaulting to `Asia/Kolkata`. The selected report date anchors all three reports. Month-to-date includes that day, and the previous-month report covers the full calendar month immediately before it.
- The database enforces the four-reading limit through four valid slots and one unique reading per user, date, and slot. The UI shows the daily-limit message when adding to a full day and the slot-conflict message when a slot is taken on a day with room.
- Sessions last seven days. The browser receives an HTTP-only cookie, and PostgreSQL stores its token hash. Set `COOKIE_SECURE=true` for an HTTPS deployment.
- With more time, I would add password recovery, login rate limiting, and periodic cleanup of expired sessions, then add a monthly chart.
