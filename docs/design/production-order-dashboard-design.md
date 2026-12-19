# Production Order Dashboard: Design

**Date:** 19 December 2026
**Inputs:** the SuDu AI pre-task brief, the Phase 1 plan (`ai-usage/phase-1-brainstorming.md`), and the reviewed mockup (a private Claude artifact, described in section 7, which is the frontend reference).

Items marked **[AI call]** were decided by the AI as a proposal. The author approved them with the spec on 19 December 2026.

---

## 1. Intent

Build one module of a manufacturing ERP: a Production Order Dashboard. A manager can list, create and update production orders. The work is SuDu AI's full-stack pre-task, judged on code quality, functionality, scalability, testing, documentation and technical decisions, with credit for auth, an AI-flavoured feature and deployment. The brief expects 4 to 6 hours and says quality beats feature count.

The author wants the required parts done well, then the optional parts in a fixed order (section 12), with every claim in the README matching the code.

## 2. Goals, non-goals, anti-goals

**Goals**
- Required: list, create and status update; input validation; error handling with correct status codes; a lightweight database; backend unit tests; a testing-strategy explanation; a README that covers setup, rationale, architecture and scalability.
- Optional, wanted: JWT login; a transparent priority score with a template-written reason; an activity history of changes; deployment with a live URL.
- A frontend that matches the reviewed mockup, is responsive, and is usable by keyboard and screen reader.

**Non-goals (described in the README only, not built):** caching, splitting into microservices, notifications, order import, machine integration, user registration, multiple roles.

**Anti-goals (a failure even if it technically works)**
- Calling the priority score "AI" or machine learning. It is a fixed formula. The reason sentence is a template, not generated text.
- Claiming the dashboard achieves SuDu AI's 80% automation goal. The README explains how the module aligns with that goal, and does not claim it.
- Scope so large that the required parts or the documentation get cut.

## 3. Constraints

- **Stack (fixed in Phase 1):** Vue 3 and Pinia; Node.js, Express and TypeScript; Zod for validation; PostgreSQL on Supabase (no SQLite); JWT auth; Vitest and Supertest; one monorepo with `frontend/` and `backend/`.
- **API envelope (fixed in Phase 1):** every response is `{ guid, code, info, data }`. `code` is the numeric HTTP status. `data` is null on failure.
- **Hosting:** two Vercel projects from one repo.
- **Brief:** `GET /api/orders`, `POST /api/orders`, `PATCH /api/orders/:id`; positive quantity and valid due date; at least two backend unit tests; justify any open-source library in the docs; state assumptions (data formats, user roles) explicitly; deliver an "AI Usage Log" section with exact prompts and outputs.
- The AI Usage Log is a scored deliverable, so each phase's prompts and outputs are logged as the work happens.

## 4. Approaches considered

**Sorting by priority across pages.** The score depends on today's date, so it is never stored.
- **A. Score in the app, sort open orders in memory, then page.** Chosen. One place for the formula and its tests, fine for thousands of rows. The README names the SQL path for larger scale. The author confirmed this on 19 December 2026.
- B. Score in SQL. Rejected: the formula would live twice, it is harder to unit test, and it ties the logic to Postgres.
- C. Stored score refreshed daily. Rejected: scores go stale between refreshes and it needs a scheduled job.


**Frontend source.** The reviewed mockup is the layout and behaviour reference. None of its code is reused.

## 5. Backend

### 5.1 Layers [AI call]
`routes` (HTTP and Zod parsing) call `services` (rules and transactions), which call `repositories` (SQL). A `PriorityScorer` interface sits behind the order service, so a trained model could replace the formula later without changing the API or the screen. Errors are thrown as typed errors and turned into envelope responses by one error handler.

### 5.2 Endpoints

| Method and path | Purpose | Success |
|---|---|---|
| `POST /api/auth/login` | Email and password, returns a JWT | 200 |
| `GET /api/orders` | List, with paging, filter, search and sort | 200 |
| `POST /api/orders` | Create an order, status Pending | 201 |
| `PATCH /api/orders/:id` | Change status | 200 |
| `GET /api/orders/:id/history` | Activity history, newest first | 200 |
| `GET /api/health` | Runs `select 1`. Used by the keep-alive check | 200 |

All except login and health require `Authorization: Bearer <token>`.

**`GET /api/orders` query:** `page` (default 1), `pageSize` (default 20, max 100), `status` (Pending, In Progress, Completed, or `open` for Pending and In Progress together; omit for all), `q` (matches order ID or product name, case-insensitive), `sort` (`priority` default, `due`, `newest`), `dir` (`default` or `reverse`). Defaults: priority highest first, due soonest first, newest first.

**Response `data`:** `{ items, page, pageSize, total, counts }`. `counts` holds the order totals per status for the filter buttons, ignoring `status` and `q`. Each item is:

```
{ id: "ORD-1002", product, quantity, status, dueDate: "19 December 2026",
  priorityScore: 89 | null, priorityLevel: "High" | "Medium" | "Low" | null,
  overdue: boolean, daysUntilDue: number,
  priorityBreakdown: { dueDate: 56, quantity: 33 } | null,
  priorityReason: "Due tomorrow, 500 units." | null }
```
Completed orders have `null` for the score, level, breakdown and reason.

**Other bodies and responses**
- `POST /api/auth/login` body `{ email, password }`; `data` is `{ token, expiresAt, user: { email, role } }`.
- `POST /api/orders` body `{ product, quantity, dueDate }`; `data` is the created item.
- `PATCH /api/orders/:id` body `{ status }`; `data` is the updated item.
- `GET /api/orders/:id/history`: `data` is `{ events: [{ id, orderId, type, from, to, actor, at }], total }`, newest first. `at` is an ISO 8601 UTC timestamp.
- The Work on these first panel calls `GET /api/orders?status=open&sort=priority&pageSize=3`. [AI call: the `open` value]

**ID format [AI call]:** the database key is an integer identity that starts at 1001. The API shows it as `ORD-1001`, and `:id` takes that string.

### 5.3 Envelope and errors
- `guid` is the request id. The frontend creates a UUID for every call and sends it in the `X-Request-Id` request header; request bodies stay plain JSON. The backend keeps a valid client id (a UUID) and otherwise generates one. It returns the same id in the `X-Request-Id` response header and in the envelope `guid`, and logs it with the request. CORS allows the header on requests and exposes it on responses.
- `code` always equals the HTTP status. Pagination fields live inside `data`.
- Unknown routes, 401, 404, 409 and unhandled 500 errors all use the envelope.

| Code | When |
|---|---|
| 400 | Zod validation failed. `info` says which field and why. |
| 401 | Missing, invalid or expired token; wrong login |
| 404 | Unknown order, or unknown route |
| 409 | Illegal status change |
| 500 | Unhandled error. `info` is generic, details go to the log only. |

### 5.4 Status rules
Allowed changes:

| From | To |
|---|---|
| Pending | In Progress |
| In Progress | Pending |
| In Progress | Completed |

Completed is final: nothing leaves it, and there is no Reopen. Everything else, including Pending straight to Completed, every change out of Completed and a change to the same status, returns 409. The server checks the current status inside the transaction, so a stale screen cannot make an illegal change. An Undo from the screen (offered for Start and Set to pending only) is an ordinary change in the reverse direction, so it writes its own history row. There is no rule that links an undo to its original change.

### 5.5 Validation (Zod)
- Product name: trimmed, 1 to 80 characters.
- Quantity: whole number, 1 to 1,000,000 [AI call on the upper limit].
- Due date: a real calendar date in `YYYY-MM-DD`. On create it must be today (UTC) or later.
- Status: one of the three values.

### 5.6 Priority score
Calculated on every read, never stored. "Today" is the server's UTC date, stated as an assumption in the README.

```
days = dueDate - today
urgency = days <= 0 ? 1 : clamp(1 - days / 14, 0, 1)
size = clamp(ln(max(quantity, 1)) / ln(2000), 0, 1)
dueDate points = round(80 * urgency)
quantity points = round(20 * size)
score = dueDate points + quantity points          (0 to 100)
level = High if score >= 70, Medium if score >= 40, otherwise Low
```
Completed orders have no score. Overdue means `days < 0` on an order that is not Completed.

The reason is a template: `"<Overdue by N days | Due today | Due tomorrow | Due in N days>, <quantity with thousands separators> units."` The weights, the 14-day window and the 2,000-unit cap are constants in one config object. They are not editable by users.

For `sort=priority`, the service loads the open orders that match the filter and search, scores and sorts them in memory, and pages them. Ties go to the sooner due date. Completed orders have no score, so they come after all open orders, ordered by due date. They are read from the database with an offset, so they are never all loaded into memory. `dir=reverse` reverses the whole list. For `sort=due` and `sort=newest` the database sorts and pages.

### 5.7 Auth [AI call on details]
One seeded demo user. Its credentials are published in the README, which says this is demo-grade. No registration. Passwords are hashed with bcrypt. The JWT lasts 8 hours, with no refresh token. The token's user email is stored as the actor in history. There is a single role, "manager". The mockup's Owner, Manager and Staff switch is a reviewer control only.

### 5.8 Activity history
Each create and each status change writes an `order_events` row in the same database transaction as the change. If the history write fails, the change is rolled back. This is covered by a test.

## 6. Data model

- `users`: id, email (unique), password_hash, role.
- `orders`: id (identity from 1001), product_name, quantity, status (check constraint), due_date, created_at, updated_at, created_by.
- `order_events`: id, order_id, type (`CREATED` or `STATUS_CHANGED`), from_status (null for CREATED), to_status, actor, created_at.
- Indexes: `orders (status, due_date)`, `orders (created_at)`, `order_events (order_id, created_at)`.
- Seed: the demo user and the six sample orders from the mockup, with their events. Schema and seed are SQL files in `backend/db/`.

## 7. Frontend (the reviewed mockup is the reference)

**Screens:** a login page, and the dashboard. The mockup has no login screen. [AI call: two routes with `vue-router`, and the token kept in memory plus `sessionStorage`.] A 401 from the API sends the user to login.

**Dashboard layout, top to bottom**
1. **Header:** page title, a count line ("6 orders, 3 high priority, 1 completed"), who is signed in with a Sign out button [AI call], and a **New order** button that opens a dialog.
2. **Work on these first:** the three open orders with the highest score. Each shows its score, level, ID, product, status and reason. There are no action buttons here. A "?" button next to the title opens the score explanation.
3. **All orders:**
   - Status filter buttons with counts (All, Pending, In Progress, Completed).
   - A search box for ID or product.
   - Sort buttons (Priority, Due date, Newest). Selecting the active one reverses it.
   - A table with columns Order ID, Product, Quantity, Status, Due date, Priority and Action. The Priority header has a "?" button.
   - Paging: "Showing 1 to 5 of 6 orders", Previous and Next, "Page 1 of 2". Page size 20 in the real app; the mockup used 5 only to demonstrate it.
4. **Selected order panel:** appears under the table when a row is clicked, and shows the order's score breakdown next to its activity history.

**Table behaviour**
- Row actions by status: Pending shows Start. In Progress shows "Set to pending" and Complete. Completed shows no action; its Action cell is empty and the Priority cell shows "Done".
- Column widths are set so row height does not change when the buttons change.
- The product name stays on one line. On narrow screens the table slides sideways.
- The order ID is plain text. The whole row is clickable to select it.
- Overdue due dates show in red with "(N days late)".

**Dialogs**
- **New order:** product name, quantity, due date, a live preview of the priority the order would get, Cancel and Create order. Errors show next to each field. After creating, the dialog closes and the filter and search are cleared. The list switches to Newest first so the new order is on page 1 [AI call: the mockup instead jumped to the page holding it]. The new order is shown with a "New" tag and scrolled into view, and focus moves to it.
- **Complete order:** asks "Complete ORD-x?" with the text "Once an order is completed it cannot be changed back.", and the buttons Cancel and Complete order. The status changes only on confirm. Focus moves into the dialog, Escape and Cancel close it, and focus returns to the Complete button.
- **How the score is built:** the formula in words, the 80/20 split, the 14-day window, the level thresholds. It is a short static text.

**Status changes**
- The change shows immediately. A message at the bottom of the screen says what happened. For Start and Set to pending it offers Undo for 8 seconds. After Complete it says "ORD-x is now Completed." and has no Undo, because Completed is final.
- If the server rejects the change, the old status is restored and the message says so, with Try again. Error messages stay until dismissed.

**States:** loading (grey placeholders), no orders (with a New order button), no match for the search or filter (with Clear filters), and a load error (with Try again).

**State management (Pinia):** one orders store holding the query (page, filter, search, sort), the current page of items, counts, loading and error flags, the selected order and its history, and the pending notice. API calls go through one client module that sends the `X-Request-Id` header, unwraps the envelope and keeps the `guid` on any error it raises. After a create or a status change, the store updates the affected row from the response, then refetches the list, the counts and the Work on these first panel.

**Accessibility**
- Real buttons and labelled inputs. Touch targets of at least 44px.
- Dialogs have `role="dialog"`, `aria-modal`, a label, focus moved in on open, Tab kept inside, Escape and a click outside to close, and focus returned to the opener.
- Opening a selected order moves focus to its heading. Messages use live regions.
- Level and status are shown as text, never by colour alone. Contrast of 4.5:1 or better.
- Smooth scrolling is off when the user prefers reduced motion.

**What is not in the real app:** the mockup's banner with preview controls, the Owner, Manager and Staff switch, and the "Next status change fails" button.

## 8. Testing strategy

- **Backend unit tests (Vitest, no database):** the priority formula (overdue, due today, far future, large and small quantity, Completed returns null, level boundaries 39/40/69/70); the status-rule table (every allowed and every illegal change); the Zod schemas; the reason template.
- **Backend integration tests (Vitest and Supertest, a throwaway PostgreSQL schema):**
  - Create returns 201 and a history row; invalid input returns 400.
  - Patch returns 200, 404 for unknown, and 409 for an illegal change.
  - List: paging, status filter, search, all three sorts and reverse, and counts.
  - Auth: 401 without a token, with an expired token, and with a wrong login.
  - Every error path uses the envelope.
  - A failing history insert rolls back the status change.
- **Frontend (Vitest and Vue Test Utils):** one component test that the order list renders and a status click calls the API; one store test for the undo and rollback flow.
- **Not covered:** browser end-to-end tests. The README says so and says what they would add.

The test schema comes from `TEST_DATABASE_URL`. [AI call: a separate Supabase project or local Postgres, chosen at build time.]

## 9. Scalability (README content, partly built)

- **Built:** server-side paging, filter and search; indexes; a pooled database connection string; open-order priority sort in memory.
- **Documented, not built:** the SQL path for priority sorting if open orders reach hundreds of thousands; caching list reads (Redis) with short expiry; a load balancer and stateless instances; a separate order service behind an API gateway; a message queue for events and notifications.

## 10. Deployment [AI call on mechanics]

- Two Vercel projects from one repo: `frontend` (Vite static build) and `backend` (Express as a serverless function).
- The backend uses Supabase's pooler connection string. CORS allows only the frontend's URL. The frontend's API URL is set at build time.
- Supabase pauses free projects after about a week of inactivity, so a scheduled request to `/api/health` keeps it awake, and the app shows a "database is waking up" message if the first call fails.
- The Express-on-Vercel setup must be checked against Vercel's current guide at deploy time, because its docs disagree on a catch-all rewrite.

## 11. Documentation deliverables

README sections: overview; setup and run; assumptions (UTC "today", single role, demo credentials, date format, ID format); architecture overview with a diagram; rationale for each technical choice and library; API reference; database schema and seed; testing strategy; scalability; how SuDu AI's 80% automation goal relates (alignment, not a claim); deployment and live URL; the **AI Usage Log** section, linked to the `ai-usage/` files.

## 12. Cut order if time runs short

First the activity history, then deployment polish, then the frontend test. Never the required features, the backend tests or the documentation.

## 13. Left to the builder

File and folder names, component structure, styling details, the exact wording of messages, the Zod error text, logging library, migration tool, and the CI setup.

Date: 19 December 2026. Priority score uses 80/20. Dashboard includes due-date range filter, table-header sorting, and Reset filters and sort.
