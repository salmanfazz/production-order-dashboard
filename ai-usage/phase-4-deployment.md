# Phase 4: Deployment

Date: 19 December 2026

## Prompt

After I reviewed the local dashboard and completed Phase 3 fixes, I want to
prepare the optional deployment carefully. Use Supabase PostgreSQL for the
database and Vercel for the frontend and backend. I will handle the account,
project creation, environment variables, and final deployment approval myself.
Help me check the deployment configuration, build settings, environment
variable names, CORS, and deployment logs. Do not print secret values. After
deployment, I will verify the hosted frontend, API, database, demo login, and
mobile layout on a real phone before adding the live demo URL to the README.

## AI response

Deployment is split into three parts so the hosted version can be checked
step by step:

1. Database: create the Supabase PostgreSQL database, apply the schema, and
   run the seed for the demo user and sample orders.
2. Backend: deploy `backend/` as its own Vercel project. Set
   `DATABASE_URL`, `JWT_SECRET`, and `FRONTEND_ORIGIN` in the hosting
   environment, then check `GET /api/health`.
3. Frontend: deploy `frontend/` as its own Vercel project. Set
   `VITE_API_URL` to the hosted backend URL before building, because the
   frontend reads it at build time.

Account ownership, organisation choice, database password, CLI login, and
final deployment approval stay with me. With my approval at each step, AI
helped with project setup, applying the schema and seed, hosting environment
setup, configuration and CORS checks, deployment logs, CLI deployment, and
the later Phase 5 redeploy. Secret values are not recorded in this log.

Deployment is not called done from local success alone. The hosted frontend,
API, database, CORS, and demo login must be tested together. The live demo
URL is added to the README only after hosted verification, with any remaining
browser UI or real-phone recheck stated plainly.

## How the output was used

I used this as the deployment checklist and kept account ownership, secrets,
and final approval under my own control. AI help was used for setup steps I
approved, configuration and log checks, deployment, and redeploy verification.
The README now records the actual hosted URLs and the checks that passed,
with remaining hosted browser UI and real-phone fixed-layout rechecks listed
as pending.

## Actual deployment result

- Frontend: https://production-order-dashboard-five.vercel.app
- Backend API: https://production-order-dashboard-api.vercel.app
- Database: Supabase PostgreSQL
- Hosting: two Vercel projects from this monorepo, `frontend/` for the web
  app and `backend/` for the API.
- Environment variable names: `DATABASE_URL`, `JWT_SECRET`, and
  `FRONTEND_ORIGIN` for the backend; `VITE_API_URL` for the frontend.

Verified on the hosted deployment: API health, demo login, order list,
search/filter/sort responses, activity history, CORS preflight for the exact
frontend origin, other origins receiving no CORS allow-origin, and the
`X-Request-Id` response header matching the response envelope `guid`.
Before Phase 5, I checked the hosted app myself, including on a real phone,
and AI helped cross-check it in Chrome. After the Phase 5 redeploy, both
Vercel projects reported Ready in production and the hosted API/CORS/guid
checks passed again.

Still pending: a full hosted browser UI pass after the Phase 5 redeploy and
my real-phone recheck of the fixed layout. `DATABASE_CA` is not set, so the
database connection is encrypted but the server certificate is not verified
against a CA.
