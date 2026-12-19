# Phase 4: Deployment preparation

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

The account, project, secret values, and final deployment approval stay with
me. AI help is limited to checking configuration, build settings, environment
variable names, CORS, and logs if something fails.

Deployment is not called done from local success alone. The hosted frontend,
API, database, CORS, and demo login must be tested together, including sign
in, order list, search, filter, sort, create order, status update, activity
history, and mobile layout on a real phone. The live demo URL is added to
the README only after that verification passes.

## How the output was used

I used this as the deployment preparation checklist and kept the account,
secrets, and final approval under my own control. Configuration and log
checks are used only to diagnose deployment issues. The README deployment
section stays as a plan until the hosted version is verified; after
verification, the live demo URL and any deployment-specific notes are added
from the actual result.
