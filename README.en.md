<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="src/web/brand/pulsewatch-symbol-dark.svg">
    <img src="src/web/brand/pulsewatch-symbol-light.svg" width="76" height="76" alt="PulseWatch — three-faced guardian">
  </picture>
</p>

<h1 align="center">PulseWatch</h1>
<p align="center"><strong>Every check counts.</strong></p>
<p align="center"><a href="README.md" lang="pt-BR">Português (Brasil)</a> · <strong>English</strong></p>
<p align="center">
  <a href="https://pulsewatch-six.vercel.app/" style="display:inline-flex;align-items:center;gap:.45rem;padding:.65rem 1.1rem;border:1px solid #c9c2b4;border-radius:999px;background:#f4f0e8;color:#252525;text-decoration:none;font-weight:600;">
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
    Try demo
  </a><br>
  <sub>The public demo is read-only and uses simulated data; the full self-hosted application runs locally with authentication, an API, and SQLite.</sub>
</p>

PulseWatch 2.0 monitors uptime and response times for websites and APIs. The dashboard surfaces outages and brings each service’s HTTP checks, incidents, and internal notifications into one workspace.

![Overview with an outage alert, metrics, latency chart, and monitor list](docs/screenshots/v2/visao-geral-desktop.png)

[Alerts](docs/screenshots/v2/alertas-desktop.png) · [Mobile settings](docs/screenshots/v2/configuracoes-celular.png) · [Mobile overview](docs/screenshots/v2/visao-geral-celular.png)

These captures show the local v2.0.0 demo with simulated data and a Brazilian Portuguese interface. The public link opens the currently published version.

## Explore the demo

- In **Visão geral** (Overview), open the unavailable monitor and switch between 24 hours and 7 days.
- In **Monitores** (Monitors), search by name or address and open the check history.
- In **Incidentes** (Incidents), select a monitor to see when each outage began, how long it lasted, and when it recovered.
- In **Alertas** (Alerts), filter the history by monitor or read state.
- In **Configurações** (Settings), view the simulated account and monitor preferences. The authenticated app allows editing.

To run the static demo on loopback:

```sh
npm ci
npm run build:demo
npm run preview:demo
```

Open `http://127.0.0.1:4173/`. The `.test` URLs, checks, incidents, and alerts are simulated. The static build bundles its data and runs without authentication, an API, or SQLite. The deployment configuration serves only `dist/demo/`. [Demo configuration](vercel.json)

## Run the full application

Install Node.js 24 and npm. Node.js includes SQLite.

```sh
git clone https://github.com/oliverzxr/pulsewatch.git
cd pulsewatch
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/`, create an account, and sign in. Vite forwards `/api` to port `3001`. To run the production build, stop the development processes, run `npm run build` and `npm start`, then open `http://127.0.0.1:3001/`. Use `/api/health` to check that the process responds.

| Variable | Local default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | API and built UI port |
| `DATABASE_PATH` | `data/pulsewatch.sqlite` | SQLite database file |
| `CHECK_INTERVAL_MS` | `300000` | Interval between checks for the same monitor |
| `CHECK_TIMEOUT_MS` | `8000` | Total deadline for DNS, connection, TLS, and HTTP |
| `MONITORS_PER_ACCOUNT` | `10` | Limit on new monitors per account |
| `PULSEWATCH_DISABLE_SIGNUP` | Disabled | Set to `1` to disable browser signup |
| `PUBLIC_ORIGIN` | Unset | Exact HTTPS origin for external use with the production build |
| `AUTH_SECRET` | Generated locally | Session secret, required in external mode |

Set variables on the process that starts the app. On loopback, the generated secret lives at `<DATABASE_PATH>.auth-key`. Keep the database and key to retain sessions across restarts. Add public addresses you are authorized to check and use URLs without secrets. The full address is stored in SQLite and displayed in the account dashboard.

## Alerts and preferences

The first failure and the first recovery in a sequence each generate an alert. Consecutive checks in the same state keep one alert per event. Both event types start enabled. In **Configurações**, each monitor has separate outage and recovery preferences. Changes apply to future events.

The **Alertas** navigation badge shows the account’s unread count. Mark individual items as read or unread in the alert history. Filter the history by monitor or read state. Removing a monitor keeps its historical alerts under its recorded name and labels the monitor as removed. The account settings also let you change your display name and the initial dashboard period.

| Authenticated route | Purpose |
| --- | --- |
| `GET /api/alerts` | History paginated by `before`, with optional `monitorId` and `state` filters |
| `PATCH /api/alerts/:id` | Set read state with `{ "read": true }` or `false` |
| `GET /api/settings` | Load the account, dashboard period, and monitor preferences |
| `PUT /api/settings/account` | Save `name` and `period` |
| `PUT /api/settings/monitors/:id` | Save the `outage` and `recovery` boolean values |

## Architecture and measurements

- **UI and API.** The client uses React, TypeScript, and Vite. One Node.js process serves the build and HTTP API and runs the scheduler. The scheduler has four active slots and eight queue slots globally and keeps running after logout.
- **Sessions and storage.** Better Auth keeps revocable sessions in SQLite. The API scopes monitor access, metrics, history, and mutations to the signed-in account. Deleting a monitor also deletes its checks.
- **Checks.** The probe sends `GET`, follows up to four redirects, and considers a final `2xx` response available. Latency measures time to the final headers. Availability uses recorded checks over 24-hour and 7-day windows. Empty buckets appear as “Sem dados” (No data). Check history lists up to 100 recent results.
- **Incidents.** The first failure opens an incident. The next available check closes the sequence. For an open incident, duration runs through the time of the query. The history includes outages that started before the selected period.
- **Direct links.** A fragment such as `/#/monitores/1` opens a monitor. The full app requires a session and monitor ownership. The static demo uses the same link format.

<details>
<summary>Operations, security, and migration</summary>

The server listens on loopback. For external use, serve the production build behind an HTTPS proxy. Set the exact `PUBLIC_ORIGIN` and a random `AUTH_SECRET` of at least 32 characters. HTTP signup is disabled in this mode. Run one process per database.

Sessions use `HttpOnly`, `SameSite=Lax` cookies with the `Secure` flag over HTTPS. Passwords use Argon2id. The API checks origins on mutations, enforces quotas, and prevents caching of private data. The probe validates DNS answers, blocks private and reserved addresses, pins the connection to the approved IP, and repeats validation on each redirect.

To provision an account, supply the password through standard input from a hidden prompt to `npm run account -- create "Operator" operator@example.com`. Use the same `DATABASE_PATH` as the app.

The migration from SQLite schema version 3 to 4 adds preferences and alert history in one transaction. Existing sessions, monitors, and checks stay in the database. Alert history starts with transitions observed after the update.

When migrating from the MVP, monitor and check IDs are retained under the reserved `pulsewatch-legacy` owner. Create the destination account, back up the database, and run `npm run account -- claim-legacy operator@example.com`. The transfer is atomic and stops on duplicate URLs.

</details>

## Tests

```sh
npm run typecheck
npm test
npm run build
npm run build:demo
npx playwright install chromium
npm run test:browser
```

The Node suite covers authentication, isolation, persistence, migrations, scheduling, checks, and alerts. Playwright runs both builds on loopback and tests outage and recovery transitions with synthetic checks and in-memory SQLite. The optional public endpoint check runs when `PULSEWATCH_TEST_URL` is set. On Windows, `PLAYWRIGHT_CHANNEL=msedge` selects the installed Edge browser. [CI workflow](.github/workflows/ci.yml)

## License

[MIT](LICENSE). [Historical MVP audit in Portuguese](docs/auditoria-tecnica.md)
