# AI Usage Log: Phase 1, Brainstorming, Scope and Mockup

**Date:** 19 December 2026

## Prompt

I am building a Production Order Dashboard as one module of a manufacturing
ERP system for the SuDu AI full-stack pre-task. Please stay focused on the
pre-task brief and cross-check my plan against it. Restate the plan in your
own words, identify what is risky or missing, and list the decisions I
still need to make.

Goal. A manager can view production orders, create new orders, and update
order status.

Tech stack. Vue 3 with Pinia for the frontend, Express with TypeScript for
the backend, PostgreSQL on Supabase for the database, JWT authentication,
and both applications hosted on Vercel from one monorepo. Use PostgreSQL in
every environment.

API response format. Every response uses the same envelope: guid, code,
info, and data. The code matches the HTTP status, info is a human-readable
message, and data contains the payload or null on failure.

Required scope. Order list, create order, status update, validation, error
handling, database, and tests.

Optional scope I want to include.

A priority score for open orders, following the brief recommendation for a
mock AI-driven feature. The backend calculates the score from quantity and
due date proximity. It returns a score from 0 to 100, a level, an overdue
flag, a points breakdown, and a short explanation.
JWT authentication.
Deployment with a live URL.
Activity history for order changes.
Documented only, not built. Caching, microservices, notifications, order
import, and machine integration.

## AI response

### Plan in my own words

Build one focused ERP module: a Production Order Dashboard where a manager
can view orders, create orders, and update status.

Use Vue 3 with Pinia for the frontend, Express with TypeScript for the
backend, PostgreSQL on Supabase, JWT authentication, and Vercel hosting for
both apps from one monorepo. Use PostgreSQL in every environment.

Every API response uses the same envelope: guid, code, info, and data. The
code matches the HTTP status, info explains the result in plain language,
and data contains the payload or null on failure.

Required scope stays first: order list, create order, status update,
validation, error handling, database, and tests.

Optional scope is limited to useful supporting features: priority score,
JWT authentication, deployment with a live URL, and activity history.
Caching, microservices, notifications, order import, and machine
integration are documented only, not built.

The priority score follows the brief recommendation. The backend calculates
it from quantity and due date proximity, then returns score, level, overdue
flag, points breakdown, and a short explanation. This was later adjusted in
Phase 3 to 80/20 after I reviewed the code.

### What is risky or missing

- Optional features must not take focus away from the required scope.
- Priority score must stay simple and explainable, or managers may not
  trust it.
- PostgreSQL on Supabase and Vercel hosting need deployment verification,
  especially database connection, CORS, and environment variables.
- The mockup can only check layout and behavior. It cannot prove real API,
  database, login, or deployment behavior.
- Activity history is useful, but it should stay simple and not become a
  full audit system.

### Decisions you still have to make

- Final priority score weight.
- Whether activity history is useful enough to keep.
- Deployment setup, live URL, and real-phone verification.
- Which small issues are acceptable limitations for submission.

## Mockup built to check alignment before specs and plan

I reviewed the mockup and asked for these changes:
- Use a dialog for the New order form so the table does not jump when
  buttons change.
- Move the priority score explanation behind a help button.
- Show the selected order score detail together with activity history.
- Remove action buttons from the priority cards.
- Keep product name on one line so the table can scroll sideways on small
  screens.
- Keep the design focused on the brief: list, create, and update orders.

The mockup was only used to agree the layout and behavior. Its code was not
reused in the final application.

## Review round: proposal, findings and the author's changes

The mockup review found that the first version needed clearer pagination,
filtering, search, loading states, empty states, and error states. It also
needed a more visible New order action, safer status changes, and a clearer
place to show the selected order score detail and activity history.

I asked for the changes above and reviewed them myself before moving to
specs and plan.

## How the output was used

The brainstorming result became the base for the design spec. The mockup
helped me check the layout before building. The final app was built from
the spec and plan in Phase 2.
