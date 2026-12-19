# Production Order Dashboard Implementation Plan

> **Historical document.** This is the plan as approved on 19 December 2026, before the build. It was not edited afterwards. One thing in it is out of date: Task 11 mentions a Reopen button on Completed rows. Reopen was removed after the build, and Completed is now final (see the last section of `ai-usage/phase-2-spec-plan-and-build.md`).

> This plan breaks the build into small tasks. Each task should be reviewed before moving to the next one.

**Goal:** Build the Production Order Dashboard: an Express and PostgreSQL API with a rule-based priority score and activity history, and a Vue 3 frontend that matches the reviewed mockup.

**Architecture:** A monorepo with `backend/` and `frontend/`. The backend is layered (routes, services, repositories) with a `PriorityScorer` interface, and every response uses the `guid`/`code`/`info`/`data` envelope. The frontend is a Vue 3 single-page app with Pinia stores and one API client that unwraps the envelope.

**Tech Stack:** Node.js, Express, TypeScript, Zod, `pg`, `jsonwebtoken`, `bcryptjs`, Vitest, Supertest; Vue 3, Vite, Pinia, `vue-router`, Vue Test Utils.

**Spec:** `docs/design/production-order-dashboard-design.md` (approved 19 December 2026). Frontend reference: the "Brief and spec check" board and the dashboard in the private mockup artifact. Its section 5 acceptance checks are Task 13's last step.

## Global Constraints

- **No git.** Do not run any git command. The author commits by hand, so this plan has no commit steps.
- **API envelope:** `{ guid, code, info, data }`. `code` equals the HTTP status. `data` is null on failure. `guid` is also the `X-Request-Id` header. Unknown routes, 400, 401, 404, 409 and 500 all use the envelope. A 500 shows a generic `info`.
- **Pagination** is inside `data`: `{ items, page, pageSize, total, counts }`. `pageSize` default 20, max 100. `status` accepts Pending, In Progress, Completed or `open`. `sort` is `priority` (default), `due` or `newest`. `dir` is `default` or `reverse`.
- **Status rules:** Pending to In Progress; In Progress to Pending; In Progress to Completed; Completed to In Progress. Everything else is 409.
- **Score:** `days = dueDate - today` (UTC). `urgency = days <= 0 ? 1 : clamp(1 - days/14, 0, 1)`. `size = clamp(ln(max(quantity,1))/ln(2000), 0, 1)`. Score = `round(60*urgency) + round(40*size)`. High is 70 and above, Medium 40 to 69, Low below 40. Completed orders have no score. Overdue means `days < 0` and not Completed. The weights are constants in one config object.
- **Validation:** product trimmed, 1 to 80 characters; quantity a whole number from 1 to 1,000,000; due date a real `YYYY-MM-DD` date, today (UTC) or later on create; status one of the three values.
- **Auth:** JWT (HS256) valid 8 hours, bcrypt hashes, one role "manager". Demo user `manager@example.com` with password `demo-password-123`, published in the README as demo-grade.
- **IDs:** database key is an integer identity from 1001, shown as `ORD-1001`.
- **Honesty:** the score is a formula and its reason is a template. The code and README never call them AI or machine learning, and never claim the 80% automation goal.
- **Frontend colours and type** come from the mockup: page `#EEF1F4`, ink `#14202B`, muted text `#4A5866`, border `#D5DBE1`, accent blue `#1F5FBF`, error `#9B1C1C`; IBM Plex Sans and IBM Plex Mono. Touch targets are at least 44px. Do not edit the mockup.
- **Frontend page size** is 20, and the real app has no preview banner, no role switch and no "next change fails" control.

## Review Focus

1. A search containing `%` or `_` must match literally, not as a wildcard. Test in Task 5.
2. A page past the last page returns 200 with empty `items` and the real `total`; `pageSize` 101 returns 400. Test in Task 7.
3. Two simultaneous `PATCH` calls on the same order: one gets 200, the other 409. Test in Task 8.
4. Impossible dates (`2026-02-30`), a quantity sent as text or with decimals, and a product of only spaces are rejected with 400. Test in Task 4.
5. A token that expires while the user is on the dashboard sends them to login and clears the stored token. Test in Task 9.

## File Structure

| Path | Responsibility |
|---|---|
| `backend/src/config.ts` | Environment and the score constants |
| `backend/src/domain/` | `types.ts`, `dates.ts`, `status.ts`, `priority.ts`: pure logic, no I/O |
| `backend/src/http/` | `envelope.ts`, `errors.ts`, `middleware.ts`: envelope, typed errors, request id, CORS, error handler |
| `backend/src/validation/schemas.ts` | Zod schemas |
| `backend/src/repositories/` | SQL only: `orderRepository.ts`, `eventRepository.ts`, `userRepository.ts` |
| `backend/src/services/` | `orderService.ts`, `authService.ts`: rules and transactions |
| `backend/src/routes/` | `health.ts`, `auth.ts`, `orders.ts` |
| `backend/src/app.ts`, `server.ts`, `api/index.ts` | App factory, local server, Vercel entry |
| `backend/db/`, `backend/scripts/seed.ts` | Schema, sample data, seed script |
| `frontend/src/api/`, `stores/`, `views/`, `components/`, `lib/`, `styles/` | Client, Pinia stores, pages, UI, the score preview, tokens |

---

### Task 1: Backend scaffold, envelope, errors, CORS, health

**Files:**
- Create: `backend/package.json`, `tsconfig.json`, `vitest.config.ts`, `.env.example`, `src/config.ts`, `src/http/envelope.ts`, `src/http/errors.ts`, `src/http/middleware.ts`, `src/routes/health.ts`, `src/app.ts`, `src/server.ts`
- Test: `backend/tests/unit/envelope.test.ts`, `backend/tests/integration/app.test.ts`

**Interfaces:**
- Produces: `Envelope<T>`; `ok(res, data, info, code?)`; `fail(res, code, info)`; `class AppError(code: 400|401|404|409|500, message)`; `interface Deps { pool: Pool; scorer: PriorityScorer; clock: () => Date; jwtSecret: string; frontendOrigin: string }`; `createApp(deps: Deps): Express`.

- [ ] **Step 1: Write the failing tests.** `envelope.test.ts`: `ok()` sends `{guid, code: 200, info, data}` with a UUID `guid` equal to the `X-Request-Id` header; `fail(res, 409, "x")` sends `data: null`. `app.test.ts` (stub pool whose `query` resolves `{rows: []}`): unknown route returns 404 envelope; a route throwing `AppError(409, "nope")` returns code 409; one throwing `new Error("secret")` returns 500 with `info` "Something went wrong." and no stack text; `GET /api/health` returns 200; a request from the allowed origin gets `Access-Control-Allow-Origin`, and from another origin it does not.
- [ ] **Step 2: Run** `cd backend && npx vitest run` and expect FAIL (modules missing).
- [ ] **Step 3: Implement** the files and interfaces above. `createApp` wires, in order: request id, JSON body parser, CORS allow-list from `frontendOrigin`, request log line with the `guid`, routes, not-found handler, error handler. Health runs `pool.query("select 1")`.
- [ ] **Step 4: Run** `npx vitest run` and expect PASS.

### Task 2: Status rules

**Files:** Create `backend/src/domain/types.ts`, `src/domain/status.ts`. Test: `backend/tests/unit/status.test.ts`.

**Interfaces:**
- Produces: `type Status = "Pending" | "In Progress" | "Completed"`; `type Level = "High" | "Medium" | "Low"`; `interface Order { id: number; product: string; quantity: number; status: Status; dueDate: string; createdAt: string; updatedAt: string; createdBy: string }`; `interface OrderEvent { id: number; orderId: number; type: "CREATED" | "STATUS_CHANGED"; from: Status | null; to: Status; actor: string; at: string }`; `canTransition(from: Status, to: Status): boolean`.

- [ ] **Step 1: Write the failing test** `status.test.ts`: a table of all 9 pairs. True for the 4 allowed pairs. False for Pending to Completed, Completed to Pending, and the three same-status pairs.
- [ ] **Step 2: Run** `npx vitest run tests/unit/status.test.ts`, expect FAIL.
- [ ] **Step 3: Implement** `canTransition` from one `TRANSITIONS` record.
- [ ] **Step 4: Run it**, expect PASS.

### Task 3: Dates and the priority scorer

**Files:** Create `backend/src/domain/dates.ts`, `src/domain/priority.ts`; modify `src/config.ts` (add `SCORE`). Test: `backend/tests/unit/priority.test.ts`, `tests/unit/dates.test.ts`.

**Interfaces:**
- Consumes: `Order`, `Level` from Task 2.
- Produces: `SCORE = { dueWeight: 60, quantityWeight: 40, horizonDays: 14, quantityCap: 2000, high: 70, medium: 40 }`; `daysBetween(from: string, to: string): number`; `todayUtc(now: Date): string`; `isRealDate(s: string): boolean`; `interface PriorityResult { score: number; level: Level; overdue: boolean; daysUntilDue: number; breakdown: { dueDate: number; quantity: number }; reason: string }`; `interface PriorityScorer { score(o: Pick<Order, "status" | "quantity" | "dueDate">, today: string): PriorityResult | null }`; `class RuleBasedScorer implements PriorityScorer`; `levelFor(score: number): Level`; `reasonFor(days: number, quantity: number): string`.

- [ ] **Step 1: Write the failing tests.** `dates.test.ts`: `daysBetween("19 December 2026","19 December 2026")` is 1 and `("19 December 2026","2026-12-14")` is -2; `isRealDate("2026-02-30")` and `"12/20/2026"` are false, `"2028-02-29"` is true. `priority.test.ts` with today `19 December 2026`; each row is quantity, due date, expected due points, quantity points, score, level: 250, 2026-12-22, 34, 29, 63, Medium. 500, 19 December 2026, 56, 33, 89, High. 1200, 2026-12-30, 0, 37, 37, Low. 20, 2026-12-14, 60, 16, 76, High. 60, 19 December 2026, 51, 22, 73, High. Also: 1 unit due today gives 60 Medium; 1 unit due 2027-02-01 gives 0 Low; 2000 units due 2026-12-30 gives 40 Medium; 1,000,000 units overdue gives 100 High; a Completed order returns `null`; `overdue` is true only when `daysUntilDue < 0`. `levelFor` of 39, 40, 69, 70 is Low, Medium, Medium, High. `reasonFor`: (-2, 20) is "Overdue by 2 days, 20 units."; (-1, 5) is "Overdue by 1 day, 5 units."; (0, 60) is "Due today, 60 units."; (1, 500) is "Due tomorrow, 500 units."; (2, 1200) is "Due in 2 days, 1,200 units."
- [ ] **Step 2: Run** `npx vitest run tests/unit`, expect FAIL.
- [ ] **Step 3: Implement** the signatures above. Dates are compared as UTC midnight so daylight saving never matters. Read all weights from `SCORE`.
- [ ] **Step 4: Run**, expect PASS.

### Task 4: Validation schemas

**Files:** Create `backend/src/validation/schemas.ts`. Test: `backend/tests/unit/schemas.test.ts`.

**Interfaces:**
- Consumes: `isRealDate` from Task 3.
- Produces: `createOrderSchema(today: string)` for `{ product, quantity, dueDate }`; `updateStatusSchema` for `{ status }`; `listQuerySchema` giving `{ page, pageSize, status?, q?, sort, dir }`; `loginSchema` for `{ email, password }`.

- [ ] **Step 1: Write the failing test.** Create: a valid body passes and the product is trimmed. These fail: product `"   "`, a product of 81 characters, quantity 0, -1, 5.5, `"5"` (a string) and 1000001; quantity 1000000 passes; due date `"2026-02-30"` and `"20/12/2026"` fail; due date before `today` fails and equal to `today` passes. Status `"Done"` fails. List query defaults: page 1, pageSize 20, sort `priority`, dir `default`; string values like `"2"` are coerced; pageSize 0 and 101, page 0, sort `name` and status `Open` fail; status `open` and `In Progress` pass. Login: a missing password and an invalid email fail. (Review Focus 4.)
- [ ] **Step 2: Run** `npx vitest run tests/unit/schemas.test.ts`, expect FAIL.
- [ ] **Step 3: Implement** the schemas. Error messages are the ones the frontend shows: "Enter a product name.", "Enter a whole number greater than zero.", "Pick a due date.", "The due date is in the past. Pick today or later.", "Use 80 characters or fewer."
- [ ] **Step 4: Run**, expect PASS.

### Task 5: Database, repositories and the test database helper

**Files:**
- Create: `backend/db/schema.sql`, `db/seed.sql`, `scripts/seed.ts`, `src/db/pool.ts`, `src/repositories/orderRepository.ts`, `eventRepository.ts`, `userRepository.ts`, `tests/helpers/testDb.ts`
- Test: `backend/tests/integration/repositories.test.ts`

**Interfaces:**
- Consumes: `Order`, `OrderEvent`, `Status` from Task 2.
- Produces: `createPool(url: string): Pool`; `createTestDb(): Promise<{ pool: Pool; reset(): Promise<void>; close(): Promise<void> }>` (a throwaway schema from `TEST_DATABASE_URL`, loaded with `schema.sql` and `seed.sql`; `reset()` reloads the seed); `escapeLike(s: string): string`; `orderRepository`: `insert(c: PoolClient, i: { product; quantity; dueDate; createdBy }): Promise<Order>`, `findById(c, id: number, forUpdate?: boolean): Promise<Order | null>`, `updateStatus(c, id, status): Promise<Order>`, `listOpen(f: { status?: Status | "open"; q?: string }): Promise<Order[]>`, `listPage(f, o: { sort: "due" | "newest"; reverse: boolean; limit: number; offset: number }): Promise<Order[]>`, `listCompleted(f, o: { reverse: boolean; limit: number; offset: number }): Promise<Order[]>`, `count(f): Promise<number>`, `counts(): Promise<{ all: number; Pending: number; "In Progress": number; Completed: number }>`; `eventRepository`: `insert(c, e: { orderId; type; from; to; actor }): Promise<void>`, `listByOrder(orderId: number): Promise<OrderEvent[]>` (newest first); `userRepository.findByEmail(email): Promise<{ email; passwordHash; role } | null>`.

- [ ] **Step 1: Write `schema.sql` and `seed.sql`** per spec section 6: tables `users`, `orders` (identity from 1001, status check constraint), `order_events`, and the three indexes. The seed has the six mockup orders 1001 to 1006 with their events and timestamps (`created_at` from each order's CREATED event, for example ORD-1006 on 19 December 2026 08:10, ORD-1003 on 2026-12-15 16:22, ORD-1002 on 2026-12-15 16:20, ORD-1001 on 2026-12-10 08:40, ORD-1004 on 2026-12-08 10:05, ORD-1005 on 2026-12-05 09:15). `scripts/seed.ts` runs both files and inserts the demo user with a bcrypt hash.
- [ ] **Step 2: Write the failing test** `repositories.test.ts`: the seed has 6 orders and `counts()` is all 6, Pending 3, In Progress 2, Completed 1; `listOpen({q: "hinge"})` returns only ORD-1003; `listOpen({q: "ORD-1002"})` returns only 1002; `listOpen({q: "%"})` and `{q: "_"}` return none (Review Focus 1); `insert` returns id 1007; `findById(c, 9999)` is null; `listByOrder(1001)` returns 2 events, newest first.
- [ ] **Step 3: Run** `TEST_DATABASE_URL=... npx vitest run tests/integration/repositories.test.ts`, expect FAIL.
- [ ] **Step 4: Implement** the repositories with parameterised SQL only. Search matches `'ORD-' || id` or `product_name` with `ILIKE` and an `escapeLike`d pattern. `status: "open"` means `status <> 'Completed'`.
- [ ] **Step 5: Run**, expect PASS.

### Task 6: Auth

**Files:** Create `backend/src/services/authService.ts`, `src/routes/auth.ts`; add `requireAuth` to `src/http/middleware.ts`. Test: `backend/tests/integration/auth.test.ts`.

**Interfaces:**
- Consumes: `userRepository.findByEmail`, `createApp`, `AppError`.
- Produces: `authService.login(email, password): Promise<{ token: string; expiresAt: string; user: { email: string; role: string } }>`; `requireAuth` sets `req.user = { email, role }`.

- [ ] **Step 1: Write the failing test.** `POST /api/auth/login` with the demo user returns 200 and `data.token`, `data.user.email`, and `expiresAt` 8 hours after the injected clock; a wrong password and an unknown email both return 401 with the same `info` "Invalid email or password."; a missing password returns 400; `GET /api/orders` with no token, with a token signed by another secret, and with an expired token each return 401 in the envelope.
- [ ] **Step 2: Run** `npx vitest run tests/integration/auth.test.ts`, expect FAIL.
- [ ] **Step 3: Implement** the service (bcrypt compare, `jsonwebtoken` sign with 8h expiry), the login route using `loginSchema`, and `requireAuth` on every `/api/orders` route.
- [ ] **Step 4: Run**, expect PASS.

### Task 7: List orders

**Files:** Create `backend/src/services/orderService.ts` (the `list` part), `src/routes/orders.ts`, `src/http/orderDto.ts`. Test: `backend/tests/integration/orders-list.test.ts`.

**Interfaces:**
- Consumes: repositories, `RuleBasedScorer`, `listQuerySchema`.
- Produces: `interface OrderDto { id: string; product: string; quantity: number; status: Status; dueDate: string; priorityScore: number | null; priorityLevel: Level | null; overdue: boolean; daysUntilDue: number; priorityBreakdown: { dueDate: number; quantity: number } | null; priorityReason: string | null }`; `toDto(o: Order, today: string, scorer: PriorityScorer): OrderDto`; `orderService.list(q: ListQuery, today: string): Promise<{ items: OrderDto[]; page: number; pageSize: number; total: number; counts: Counts }>`; route `GET /api/orders`.

- [ ] **Step 1: Write the failing tests** with the clock fixed at `19 December 2026T09:30:00Z` and a logged-in token. Default call: 6 items in the order ORD-1002, 1004, 1006, 1001, 1003, 1005 (the Completed order last, with `priorityScore` null and `overdue` false); 1002 has score 89, breakdown 56 and 33, reason "Due tomorrow, 500 units."; `counts` is all 6, Pending 3, In Progress 2, Completed 1 and `total` 6. `status=open&sort=priority&pageSize=3` returns 1002, 1004, 1006. `pageSize=2&page=2` returns 1006, 1001. `pageSize=5&page=2` returns only 1005. `sort=due` gives 1005, 1004, 1002, 1006, 1001, 1003; `sort=newest` gives 1006, 1003, 1002, 1001, 1004, 1005; `dir=reverse` reverses each. `status=Completed` returns only 1005. `q=hinge` returns 1003. `counts` ignores `status` and `q`. `page=9&pageSize=2` returns 200, empty `items`, `total` 6 (Review Focus 2). `pageSize=101` returns 400 in the envelope.
- [ ] **Step 2: Run** `npx vitest run tests/integration/orders-list.test.ts`, expect FAIL.
- [ ] **Step 3: Implement `list`.** For `sort=priority`, load the matching open orders with `listOpen`, score and sort them in memory (ties go to the sooner due date), then page. Completed orders follow all open ones, ordered by due date, read with `listCompleted` and an offset so they are never all loaded. `dir=reverse` reverses the whole sequence. For `due` and `newest`, use `listPage`.
- [ ] **Step 4: Run**, expect PASS.

### Task 8: Create, change status, history

**Files:** Modify `backend/src/services/orderService.ts`, `src/routes/orders.ts`. Test: `backend/tests/integration/orders-write.test.ts`.

**Interfaces:**
- Consumes: Tasks 2 to 7.
- Produces: `orderService.create(input: { product; quantity; dueDate }, actor: string, today: string): Promise<OrderDto>`; `changeStatus(id: number, status: Status, actor: string, today: string): Promise<OrderDto>`; `history(id: number): Promise<{ events: { id; orderId; type; from; to; actor; at }[]; total: number }>`; routes `POST /api/orders` (201), `PATCH /api/orders/:id`, `GET /api/orders/:id/history`. `:id` is `ORD-1001` style; anything else is 404 "Order not found."

- [ ] **Step 1: Write the failing tests.** Create returns 201, `data.id` "ORD-1007", status Pending, score fields filled, and a CREATED history row whose actor is the token email; a past due date returns 400 whose `info` mentions the due date; a bad quantity returns 400. `PATCH` Pending to In Progress returns 200 and writes a STATUS_CHANGED row; Pending to Completed returns 409 with `info` "Cannot change status from Pending to Completed."; Completed to In Progress returns 200; same status returns 409; `ORD-9999` and `abc` return 404. History for ORD-1001 is newest first with `total` 2 plus any new rows. Two simultaneous `PATCH` calls from Pending to In Progress on one order (`Promise.all`) give exactly one 200 and one 409 (Review Focus 3). A test trigger that makes the `order_events` insert fail makes `PATCH` return 500 and leaves the order Pending.
- [ ] **Step 2: Run** `npx vitest run tests/integration/orders-write.test.ts`, expect FAIL.
- [ ] **Step 3: Implement** both writes in one transaction each. `changeStatus` reads the row with `findById(..., true)` (`FOR UPDATE`), checks `canTransition`, updates, writes the event, then commits. The history endpoint and the event writes are the first thing cut if time runs short.
- [ ] **Step 4: Run the whole backend suite** `npx vitest run`, expect PASS.

### Task 9: Frontend scaffold, API client, auth, login

**Files:**
- Create: `frontend/package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.ts`, `App.vue`, `router.ts`, `styles/tokens.css`, `styles/base.css`, `api/types.ts`, `api/client.ts`, `stores/auth.ts`, `views/LoginView.vue`
- Test: `frontend/tests/client.test.ts`, `tests/auth.test.ts`

**Interfaces:**
- Produces: `class ApiError(code: number, message: string)`; `createClient(o: { baseUrl: string; getToken: () => string | null; onUnauthorized: () => void }): { get<T>(path: string, params?: Record<string, string | number | undefined>): Promise<T>; post<T>(path: string, body: unknown): Promise<T>; patch<T>(path: string, body: unknown): Promise<T> }`; `useAuthStore()` with `token`, `user`, `isAuthenticated`, `login(email, password): Promise<void>`, `logout(): void`; types mirroring `OrderDto`, `OrderEvent`, `Counts`.

- [ ] **Step 1: Write the failing tests.** Client: a 200 envelope resolves to `data`; a 409 envelope throws `ApiError` with code 409 and the `info` text; a 401 calls `onUnauthorized` once and throws; a network failure throws `ApiError(0, "Could not reach the server.")`; the token is sent as `Authorization: Bearer`. Auth store: `login` keeps the token in memory and `sessionStorage`; `logout` clears both; a 401 from any later call logs out and the router moves to `/login` (Review Focus 5); the router redirects a signed-out user from `/` to `/login`.
- [ ] **Step 2: Run** `cd frontend && npx vitest run`, expect FAIL.
- [ ] **Step 3: Implement** the files above. `tokens.css` holds the mockup colours and fonts from Global Constraints. `LoginView` has labelled email and password fields, a 44px submit button and an inline error "Invalid email or password."
- [ ] **Step 4: Run**, expect PASS.

### Task 10: Orders store

**Files:** Create `frontend/src/stores/orders.ts`, `src/lib/dates.ts`. Test: `frontend/tests/ordersStore.test.ts`.

**Interfaces:**
- Consumes: `createClient` from Task 9.
- Produces: `useOrdersStore()` with state `query { page; pageSize: 20; filter: "All" | Status; q; sort; reverse }`, `items`, `total`, `counts`, `top`, `loading`, `error`, `selectedId`, `history`, `notice: { kind: "ok" | "error"; text; undo?; retry? } | null`, `revealId`; actions `fetch()`, `fetchTop()`, `setFilter(f)`, `setSearch(q)`, `setSort(key)`, `setPage(n)`, `changeStatus(id, to)`, `createOrder(input)`, `select(id)`, `closeSelection()`, `dismissNotice()`.

- [ ] **Step 1: Write the failing tests** with a fake client and fake timers. `setSort` on the active key flips `reverse`; a new key sets it false; `setFilter`, `setSearch` and `setSort` reset the page to 1. `changeStatus("ORD-1002","In Progress")` updates the row at once, and on success sets an ok notice "ORD-1002 is now In Progress." with `undo`, which clears itself after 8000 ms. If the client throws `ApiError`, the row returns to its old status and the notice is an error with `retry`, with no timeout. `undo` sends the reverse status. `createOrder` success sets filter All, search empty, sort newest, page 1, and `revealId` to the new id. A failed `fetch` sets `error` and clears `loading`. After a change or create, `fetch`, `fetchTop` and the counts are refreshed.
- [ ] **Step 2: Run** `npx vitest run tests/ordersStore.test.ts`, expect FAIL.
- [ ] **Step 3: Implement** the store. `fetchTop` calls `GET /api/orders?status=open&sort=priority&pageSize=3`.
- [ ] **Step 4: Run**, expect PASS.

### Task 11: Dashboard shell and table

**Files:** Create `frontend/src/views/DashboardView.vue`, `components/AppHeader.vue`, `TopPriorityPanel.vue`, `OrdersToolbar.vue`, `OrdersTable.vue`, `PaginationBar.vue`, `StatusPill.vue`, `LevelPill.vue`. Test: `frontend/tests/ordersTable.test.ts`, `tests/topPanel.test.ts`.

**Interfaces:**
- Consumes: `useOrdersStore`.
- Produces: components with no props beyond the store, except `OrdersTable` (`items`, emits `select`, `status-change`) and `PaginationBar` (`page`, `pages`, `total`, `from`, `to`).

- [ ] **Step 1: Write the failing tests.** `OrdersTable`: seven headers in order Order ID, Product, Quantity, Status, Due date, Priority, Action; the order ID is plain text (no link or underline class); the product cell has the `nowrap` class; a Pending row shows only "Start"; In Progress shows "Set to pending" and "Complete"; Completed shows "Reopen"; clicking "Start" on ORD-1002 calls `changeStatus("ORD-1002", "In Progress")`; clicking a row calls `select`; an overdue date shows "(2 days late)". `TopPriorityPanel`: three cards, each with score, level, ID, product, status and reason; the only button in the panel is the "?" info button.
- [ ] **Step 2: Run** `npx vitest run tests/ordersTable.test.ts tests/topPanel.test.ts`, expect FAIL.
- [ ] **Step 3: Implement** the components to match the mockup: header with count line, who is signed in, Sign out and New order; filter buttons with counts; search box; sort buttons; the table inside an `overflow-x: auto` wrapper with `min-width: 1110px` and column widths 110, auto (minimum 220), 80, 110, 190, 150, 260 so row height does not change when buttons change; paging text "Showing 1 to 5 of 6 orders" with Previous and Next (a disabled button when there is no page).
- [ ] **Step 4: Run**, expect PASS.

### Task 12: Dialogs and the selected-order panel

**Files:** Create `frontend/src/components/AppDialog.vue`, `NewOrderDialog.vue`, `ScoreInfoDialog.vue`, `OrderDetailPanel.vue`, `src/lib/priorityPreview.ts`. Test: `frontend/tests/dialog.test.ts`, `tests/newOrderDialog.test.ts`, `tests/detailPanel.test.ts`, `tests/priorityPreview.test.ts`.

**Interfaces:**
- Produces: `AppDialog` (props `titleId`, `initialFocus`; emits `close`; `role="dialog"`, `aria-modal`); `previewPriority(quantity: number, dueDate: string, today: string): { score: number; level: Level; reason: string } | null` (the same formula as the backend, with the same constants, noted in the README as a deliberate duplicate).

- [ ] **Step 1: Write the failing tests.** `AppDialog`: Escape and a click on the backdrop emit `close`; Tab on the last control moves focus to the first, and Shift+Tab on the first moves it to the last; on close, focus returns to the element that opened it. `NewOrderDialog`: submitting an empty form shows "Enter a product name.", "Enter a whole number greater than zero." and "Pick a due date." next to the fields; a past date shows "The due date is in the past. Pick today or later."; a valid form calls `createOrder` with the trimmed product; with quantity 500 and due 19 December 2026 on 19 December 2026 the preview reads "Priority if created now: 89 (High). Due tomorrow, 500 units." `priorityPreview`: the same five mockup rows as backend Task 3 give 63, 89, 37, 76, 73. `OrderDetailPanel`: shows "Due date: due in 14 days" with "0 of 60" and "Quantity: 1,200 units" with "37 of 40" for ORD-1003; a Completed order shows "This order is completed, so it has no priority score."; history entries appear newest first with "by manager@example.com" style actors (the history list is the first thing cut).
- [ ] **Step 2: Run** `npx vitest run tests/dialog.test.ts tests/newOrderDialog.test.ts tests/detailPanel.test.ts tests/priorityPreview.test.ts`, expect FAIL.
- [ ] **Step 3: Implement** the dialogs as in spec section 7: focus moves in on open, Escape and backdrop close, return focus to the opener. `ScoreInfoDialog` is the static text from the mockup: 60 and 20 points, the 14-day window, the High and Medium thresholds. Both "?" buttons (next to "Work on these first" and in the Priority header) open it. Selecting a row moves focus to the detail panel heading.
- [ ] **Step 4: Run**, expect PASS.

### Task 13: Screen states, notice bar and acceptance

**Files:** Create `frontend/src/components/StatePanels.vue`, `NoticeBar.vue`, `src/lib/motion.ts`. Test: `frontend/tests/states.test.ts`, `tests/noticeBar.test.ts`.

**Interfaces:**
- Produces: `StatePanels` (renders loading, empty, no match or error from the store); `NoticeBar`; `scrollBehavior(): "auto" | "smooth"` (auto when the user prefers reduced motion).

- [ ] **Step 1: Write the failing tests.** Loading shows "Loading orders..." with `aria-busy="true"`. An empty store shows "No production orders yet" and a New order button. A search with no hits shows "No orders match" and "Clear filters", which resets filter and search. A failed fetch shows "Orders could not be loaded" with "Try again", which refetches. `NoticeBar`: an ok notice with `undo` shows an Undo button and clears after 8000 ms; an error notice shows "Try again", stays until dismissed, and is announced in a `role="alert"` region; ok messages go to a `role="status"` region. `scrollBehavior()` returns "auto" when `(prefers-reduced-motion: reduce)` matches.
- [ ] **Step 2: Run** `npx vitest run tests/states.test.ts tests/noticeBar.test.ts`, expect FAIL.
- [ ] **Step 3: Implement** the panels and notice bar, and use `scrollBehavior()` wherever the app scrolls. Wire `DashboardView` so each state replaces the table area as in the mockup.
- [ ] **Step 4: Run the whole frontend suite** `npx vitest run`, expect PASS.
- [ ] **Step 5: Acceptance.** Run the backend (`npm run dev`) and the frontend (`npm run dev`) against the seeded database. In the browser, go through the 10 acceptance checks on the mockup's "Brief and spec check" board and the differences listed in its section 3. Fix every mismatch before moving on.

### Task 14: Deployment settings and documentation

**Files:** Create `backend/vercel.json`, `backend/api/index.ts`, `frontend/vercel.json`, `README.md`; modify `docs/` as needed. No automated test; verification is the commands below.

**Interfaces:**
- Consumes: everything above.
- Produces: two deployable projects and the README sections in spec section 11.

- [ ] **Step 1: Backend settings.** `api/index.ts` exports the app from `createApp`. `vercel.json` rewrites all paths to it and sets a daily cron on `GET /api/health`. The connection string is Supabase's pooler string from `DATABASE_URL`. Check the current Vercel Express guide before finalising the rewrite, because its docs disagree.
- [ ] **Step 2: Frontend settings.** `vercel.json` rewrites all paths to `index.html`. `VITE_API_URL` is read at build time. Show "The database is waking up. Try again in a moment." when the first request fails.
- [ ] **Step 3: Verify the builds.** Run `npm run build` in `backend/` and `frontend/`; both must finish with no errors.
- [ ] **Step 4: Write the README** with every section from spec section 11, including the demo credentials, the note that the frontend score preview duplicates the backend formula on purpose, the justification for each library, and a plain paragraph on SuDu AI's 80% automation goal that explains alignment and claims nothing.
- [ ] **Step 5: Finish the AI Usage Log.** Fill in "How the output was used" in `ai-usage/phase-1-brainstorming.md`, add an entry for the spec and plan phase, and link both from the README's "AI Usage Log" section.
- [ ] **Step 6: Final check.** Run `npx vitest run` in both folders and read the README once from a clean checkout's point of view (setup steps work in order).

---

## Self-review notes

- **Spec coverage:** sections 5.1 to 5.8 map to Tasks 1 and 3 to 8; section 6 to Task 5; section 7 to Tasks 9 to 13; section 8 to the tests in each task; sections 9 to 11 to Task 14; section 12 (the cut order) is flagged in Tasks 8 and 12.
- **Not covered by tasks, left to the builder:** logging library, migration tool, CI, component file layout beyond the table above.
- **Names checked across tasks:** `PriorityScorer`, `OrderDto`, `Counts`, `changeStatus`, `listOpen` and `listCompleted` are defined once and used with the same names later.


Date: 19 December 2026. Priority score uses 80/20. Dashboard includes due-date range filter, table-header sorting, and Reset filters and sort.
