# AI Usage Log: Phase 3, Review and Fixes

**Date:** 19 December 2026

## Prompt 1: check the dashboard against the brief and fix small issues

After I reviewed the code and checked the dashboard against the brief, I
found a few adjustments to make. I directed the fixes and reviewed the
final changes myself before accepting them.

I checked the API, frontend flows, tests, builds, and required dashboard
behavior locally. The main brief decisions are already correct: PATCH
status update, Vitest tests, paging for the order list, JWT auth, and
priority score.

Please help me fix only the small issues from my check:
- Pagination copy should say "1 order", not "1 orders".
- Create dialog preview wording should be clear when the due date is in
  the past.
- Check the mobile layout and make sure the page does not overflow. The
  orders table can scroll sideways on small screens, but it should be clear
  to the user.
- Clarify README scalability, microservices evolution, and AI usage
  explanation.

Do not change the brief decisions. I will review the final changes myself
before accepting them.

## AI response

### What the AI proposed

Apply the small fixes, keep the brief decisions as they are, check the
mobile layout, and rerun tests and builds.

### What was changed

- Fixed singular pagination copy.
- Fixed past due-date preview wording.
- Checked mobile layout and added a clear hint for sideways table
  scrolling on small screens.
- Clarified README scalability and AI usage explanation.

### What is risky or missing

- Mobile layout was checked in a narrow browser view, not on a real phone.
- Screen-reader and full keyboard-only testing were not completed.
- Deployment behavior still needs separate verification if deployed.

### Decisions I still needed to make

- Whether to deploy and verify on a real phone as Phase 4.
- Whether the mobile table behavior is acceptable for submission.

## Review round

I reviewed the fixes myself after the checks. The brief decisions stayed
the same: PATCH, Vitest, paging, JWT auth, and priority score.

## Checks run after the edits

- Backend tests: 216 passed.
- Frontend tests: 258 passed.
- Backend typecheck and build: clean.
- Frontend typecheck and build: clean.
- Mobile layout check: page did not overflow; orders table scrolls
  sideways by design.

## How the output was used

The fixes were accepted after my review. This prompt shows my check
against the brief, with AI helping apply approved fixes and rerun checks.

## Prompt 2: adjust priority score, filtering, sorting, and reset

After I reviewed the code and checked the dashboard against the brief, I
found a few adjustments to make. I directed the fixes and reviewed the
final changes myself before accepting them.

First, priority score. With the old 60/40 rule, an overdue order does not
look fully urgent if quantity is not large. Please adjust it to 80/20:
80 points for due-date urgency and 20 points for quantity workload.

Reasoning:
- Due date is the main urgency signal, so overdue orders should already
  start from 80 points.
- Quantity still matters because larger orders need more production
  capacity, material, and planning.
- A score of 100 means maximum urgency plus maximum workload.
- Show score reasoning clearly: due-date points, quantity points, overdue
  badge, and a short reason such as "Overdue by 2 days, 500 units".

Second, add a due-date range filter using date pickers:
- From date and To date.
- Works with status, search, sorting, and paging.
- Invalid range should show a clear message and not break the list.

Third, improve table sorting:
- Allow sorting from table headers where it makes sense: Order ID,
  Product, Quantity, Status, Due Date, and Priority.
- Clicking the active sort again reverses direction.
- Keep sort labels clear for keyboard and screen-reader users.

Fourth, add a reset button for filter and sort:
- Label: "Reset filters and sort".
- Show it only when the view differs from default.
- Reset status, search, due-date range, and sort back to Priority highest
  first and page 1.

Please update backend, frontend, tests, README, and score explanation
consistently. I will review the final changes myself before accepting them.

## AI response

### What the AI proposed

Change the priority formula from 60/40 to 80/20, keep quantity as workload
signal, add due-date range filtering, move sorting into table headers, and
add one reset action for filters and sort.

### What was changed

- Priority score now uses 80 points for due-date urgency and 20 points
  for quantity workload.
- Overdue orders now score from 80 to 100 depending on quantity.
- Score explanation shows due-date points, quantity points, overdue state,
  and the reason.
- Dashboard supports due-date range filtering with From and To date
  pickers.
- Table headers support sorting by Order ID, Product, Quantity, Status,
  Due Date, and Priority.
- Reset filters and sort button appears only when the view differs from
  default.
- Tests and README were updated for the new behavior.

### What is risky or missing

- Existing score examples must use 80/20, not 60/40.
- Date range filter must handle empty From, empty To, and invalid range.
- Mobile layout must still fit date pickers, sorting headers, and reset
  button.
- Real-phone testing still belongs to deployment verification.

### Decisions I still needed to make

- Whether 80/20 is final, or quantity should be weaker at 90/10.
- Whether date range filter should be due date only, or also created date.
- Whether reset label should stay "Reset filters and sort" or become
  shorter.

## Review round

I reviewed the score change, date range filter, table sorting, and reset
button myself. The score now matches manager thinking better: overdue is
already critical, and quantity only adjusts ranking by workload.

## How the output was used

The 80/20 score rule, score reasoning, due-date range filter, table
sorting, and reset button were accepted after my review and merged into
Phase 3.
