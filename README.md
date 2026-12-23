# 377-Final---OutcastShell[README.md](https://github.com/user-attachments/files/36743958/README.md)
# OutcastShell

**A little more outside.**

OutcastShell is a weather planning app for fitting a walk, run, bike ride, picnic, or photo outing around a busy day. Search a place, compare weather and daylight, and save an activity for later.

## What you can do

- Search cities and addresses; select the right match.
- Check current conditions, a seven-day forecast, and the next 24 hours.
- Compare temperature and rain probability in an interactive Chart.js chart or an accessible table.
- Choose a date with Flatpickr and find hourly starts that match your rain and daylight preferences.
- View sunrise, sunset, and daylight duration for the selected date.
- Save, retrieve, and remove plans in Supabase. Plans are separated by a browser cookie.

## Pages

| Page | Purpose |
| --- | --- |
| `index.html` | Search and weather dashboard |
| `planner.html` | Hourly forecasts, daylight, suggested activity times, saved plans |
| `about.html` | Purpose, data sources, limitations |
| `help.html` | Instructions and troubleshooting |

## Target browsers

Designed for current Chrome, Edge, Firefox, and Safari on desktop, plus Safari on iOS and Chrome on Android. Layout adapts down to 360px. JavaScript, cookies, and an internet connection are required for interactive features. See `docs/TESTING.md` for what was actually verified; browser targets are not a claim that every device has been tested.

## Data sources

- [Open-Meteo](https://open-meteo.com/en/docs): current conditions, daily and hourly forecasts. Free API use is for noncommercial evaluation/prototyping and subject to provider limits.
- [Nominatim / OpenStreetMap](https://nominatim.org/release-docs/latest/api/Search/): city and address coordinates. [Usage policy](https://operations.osmfoundation.org/policies/nominatim/).
- [Sunrise-Sunset.org](https://sunrise-sunset.org/api): daylight times, API v2.
- Supabase Postgres: saved activity plans.

Attribution links appear on every page. No external API key is needed for the three weather/location/daylight providers. Supabase requires the server-only configuration below.

[Developer manual](#developer-manual) · [Setup guide](docs/SETUP.md) · [API mapping](docs/API-MAPPING.md)

---

# Developer Manual

This section is for someone taking over the codebase. A copy of the setup/API information is also in `docs`, as required by the project brief.

## Project structure

This project retains the supplied assignment's separate HTML pages, shared `styles.css` and `common.js`, and page-specific scripts. The stock and dog pages have been replaced by weather planning pages. No frontend framework or bundler is required. The uploaded starter contained no Node backend; `server.js` and `lib/app.js` add that layer.

```text
outcastshell/
  index.html          Weather dashboard
  home.js             Dashboard behavior
  planner.html        Activity planner
  planner.js          Date selection, suggestions, saved plans
  about.html          About page
  help.html           Help page
  common.js           Shared fetch, search, formatting and charts
  styles.css          Shared responsive styles
  favicon.svg         Original horizon mark
  server.js           Local / Vercel entry point
  lib/app.js          Express routes, provider caching, database access
  docs/               Setup, SQL, API mapping, tests, requirements
  tests/              Node HTTP integration tests
  package.json        Scripts and pinned dependencies
  package-lock.json   Reproducible installation
  vercel.json         Route all requests through the Node function
  .env.example        Configuration names only
```

## Install and start

Use **Node.js 24 LTS** and npm. From this folder:

```bash
npm ci
cp .env.example .env
npm start
```

Open **http://localhost:3000**. Do not use VS Code Live Server: it cannot run the backend routes. `npm run dev` enables Node's file watcher.

Weather, location searches, and daylight work independently of Supabase. To enable saved plans:

1. Create a Supabase project.
2. In its SQL Editor, run `docs/schema.sql`.
3. Copy the project URL and **legacy service_role API key** from the project settings into `.env`. The REST adapter uses a JWT service-role key as both `apikey` and Bearer authorization; do not substitute the publishable/anon key.
4. Set `APP_URL=http://localhost:3000` locally.
5. Restart the server and save a plan from Planner. Refresh the page to verify persistence.

Never commit `.env` or put the service-role key in browser JavaScript. Only `.env.example` belongs on GitHub. The app uses Node's built-in fetch to access Supabase's REST API; a Supabase SDK is not needed.

## How requests move through the app

The frontend calls only relative `/api/...` URLs. Express validates the inputs and calls the providers or Supabase. This avoids browser CORS issues and keeps database credentials on the server. The third-party frontend libraries are installed with npm and served locally under `/vendor/`.

`common.js` keeps the selected location in localStorage. It never stores a database key. A separate, random HttpOnly `outcast_session` cookie identifies a browser for plan access. It lasts one year and uses SameSite=Strict (and Secure in production). This is lightweight browser isolation, **not an account system**: clearing cookies loses access, and plans do not follow users across devices.

The service-role key bypasses RLS, so every database read and delete is explicitly filtered by that browser session. Inserts use a server-assigned session; client-supplied session fields are ignored. RLS is enabled with no public policies, blocking direct anon/authenticated access to this table. Static routes use an explicit allowlist so server code and `.env` cannot be downloaded.

## Server API

Errors are JSON: `{ "error": "Helpful explanation" }`. Browser calls do not need an Authorization header. POST/DELETE are restricted to same-origin browser requests. A missing Supabase configuration returns 503, rather than pretending a plan was saved.

| Method and endpoint | Inputs | Returns / behavior |
| --- | --- | --- |
| `GET /api/locations?q=College%20Park` | Search text, 2–100 characters | `{ results: [{ name, lat, lon }] }` from Nominatim, up to five matches |
| `GET /api/weather?lat=38.98&lon=-76.93` | Latitude −90…90, longitude −180…180 | Open-Meteo `current`, `hourly`, `daily`, timezone, units, plus `fetched_at` |
| `GET /api/daylight?lat=38.98&lon=-76.93&date=2026-12-23` | Coordinates, valid `YYYY-MM-DD` date | Sunrise-Sunset v2 response; times have location offsets, polar events may be null |
| `GET /api/plans` | Browser session cookie assigned automatically | `{ plans: [...] }`, up to 100 plans belonging to this browser |
| `POST /api/plans` | JSON body described below | `201 { plan: {...} }`; inserts a plan in Supabase |
| `DELETE /api/plans/:id` | Plan UUID | `{ deleted: "uuid" }`; only removes this browser's own plan; 404 otherwise |

Example save body (use an actual future date when testing):

```json
{
  "location": "College Park, Maryland, USA",
  "lat": 38.980666,
  "lon": -76.9369189,
  "activity": "Walk",
  "date": "2027-01-01",
  "time": "15:00",
  "duration": 60,
  "timezone": "America/New_York",
  "notes": "Take the long way."
}
```

Allowed activities: Walk, Run, Bike ride, Photography, Picnic, Other. Duration: integer, 30–240 minutes. Notes: up to 300 characters. Location name: 1–200 characters. Server validation rejects malformed input and past start times in the selected timezone. The UI limits dates to the current forecast; the API accepts any future date (without validating that a forecast exists).

Common status codes: 400 invalid input, 403 cross-origin write, 404 missing route/plan, 413 oversized body, 415 wrong content type, 429 geocoding queue full, 502 provider/database failure, 503 missing database configuration. Provider details and secrets are not returned in error messages.

## Forecast and suggestion rules

- Weather uses Fahrenheit and mph, seven forecast days, and `timezone=auto`.
- Wall-clock times in forecast strings are interpreted in the selected place, not the browser's timezone. Sunrise-Sunset v2 returns offset timestamps in the place's timezone.
- A suggested start must satisfy all sampled hours for the whole duration: temperature 40–90°F, wind under 20 mph, rain probability at or below the chosen threshold, and no thunderstorm code.
- If daylight-only is selected, the activity must start after sunrise and finish before sunset. Missing daylight data prevents daylight-only suggestions.
- Matching starts are ranked by mean rain chance plus distance from 68°F; the best three are shown in time order. They can overlap.
- Starts are on the hour. Hourly data cannot describe minute-by-minute changes.
- Users may save their own future time even when it does not meet these suggestions. Suggestions are convenience preferences, not a safety recommendation.
- Fetch states and request versions prevent late responses from overwriting a more recently selected place/date.

## Caching and provider limits

Weather is cached for five minutes; locations and date-specific daylight for 24 hours. The cache holds at most 150 keys per Node instance. Concurrent identical calls are coalesced. Upstream calls have an eight-second timeout and browser calls a 15-second timeout. The UI searches on form submission, never per keystroke.

Nominatim calls are serialized and spaced at least 1.1 seconds apart **per server instance**, with a bounded queue. On Vercel, separate instances do not share this limiter or cache. Before growing beyond a small classroom demo, use a shared global limiter or your own/provider-hosted Nominatim service to respect the provider's application-wide one-request-per-second policy. `APP_URL` identifies your application in the User-Agent.

## Run tests

```bash
npm test
```

Tests use Node's test runner and a local HTTP server. External services are mocked; tests do not need secrets or write to a real database. They cover static-file boundaries, validation, provider proxying/caching, missing configuration, database writes, session scoping, and cross-origin restrictions. See `docs/TESTING.md` for manual and browser checks.

## Deploy to Vercel

1. Put these files at the root of your public project repository. Preserve `lib`, `docs`, `tests`, `.gitignore`, and `.env.example`. Exclude `node_modules` and `.env`.
2. Import the repository into Vercel. Use the repository root. `vercel.json` builds `server.js` as a Node function and routes page/API requests to it. This is a server application, not a static GitHub Pages site.
3. Select Node.js 24 in project settings. Leave custom build/output directory overrides empty; npm dependencies install from the lockfile. If Vercel detects a different framework, select Other; the included builds configuration handles routing.
4. Add `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_URL` in Vercel environment variables. Set `APP_URL` to your actual production origin, e.g. `https://your-project.vercel.app` (no path).
5. Deploy/redeploy after changing environment variables. Check `/`, `/planner.html`, `/api/plans`, date selection, save → refresh → remove, and mobile layout.
6. Test against your real Supabase table and verify that the plan appears there. Submit both the public GitHub link and deployed URL.

Vercel previews have different origins; set an appropriate `APP_URL` for that deployment environment if you want to test plan writes on a preview domain. A mismatched origin returns 403.

## Known limitations and roadmap

- No accounts, reminders, collaboration, or cross-device recovery. Existing rows are not automatically purged when cookies expire. A future scheduled cleanup can remove old plans.
- No official severe-weather alerts, air quality, route hazards, or minute-level forecasts.
- Sunrise/daylight data can be absent at polar locations; the UI handles null events.
- External downtime and rate limits can affect the app; no invented forecast or fake database fallback is used.
- Session cookies provide browser isolation, not full user authentication. Production work should add accounts, quotas, monitoring, a shared geocoding limiter, and retention controls.
- No real Supabase project or Vercel account is bundled. Those connections must be configured and verified by the repository owner.
- The source files supplied were the Assignment 2 frontend. If your instructor has a separate Week 13 backend template, reconcile its required server entry/layout before submission.

Next: add login for cross-device plans, a Celsius/mph preference, official weather alerts, shared provider rate limiting, and plan export.

## Team and handoff

Add your actual team members and their contributions here, and have each person contribute through their own GitHub account. No contribution history is fabricated in this package. Review the source, personalize the text where appropriate, and be ready to explain the data flow, database setup, frontend libraries, and suggestion rules.
