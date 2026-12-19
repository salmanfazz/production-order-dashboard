# Phase 5: Production review and fixes

Date: 19 December 2026

Status: fixes committed and redeployed. Hosted browser UI QC and my real-phone recheck of the fixed layout are still pending.

## Prompt

After the dashboard went live, I did QC on the production app myself,
including on a real phone, where the phone-layout finding was the same. I also
asked the AI to cross-check the hosted app using Claude in Chrome: mobile
emulation in Responsive mode and the iPhone preset, every sort header and
direction, create-order edge cases, and the network panel for headers, CORS and
request ids. We combined my QC findings with that cross-check, and I directed
these twelve fixes, with tests and without a commit, push or redeploy:

1. On a phone, New order needed a scroll back to the top before it could be used.
2. Typing a due-date range could apply an in-between date and overwrite the range I meant.
3. After a status change, the activity history and the status counts could lag behind.
4. Creating an order switched the table to Order ID, highest first, instead of keeping my sort.
5. A huge quantity gave an error that did not say the maximum is 1,000,000.
6. A product name over 80 characters was silently cut off while typing.
7. A product name of only spaces still showed a priority preview.
8. A product name that already exists gave no warning.
9. On a phone, the search box was narrow and pushed to the right.
10. On a phone, the Priority and Action columns needed sideways scrolling, and a half-scrolled table cut off the buttons.
11. A console error badge appeared after a reload.
12. Check that `aria-sort` on the table headings is correct.

I asked for a backup outside the repository before any edit, a check that
secrets and build output were not copied, and a clear report of what was and
was not verified.

## AI response

The AI took a backup of the project outside the repository (without `.env`
files, `node_modules`, `dist` or `.vercel`), recorded a clean starting point
(306 frontend tests and 247 backend tests passing), and then worked one fix at a
time, writing each test first and watching it fail for the right reason.

- **Phone layout (1, 9, 10).** On a phone, New order floats at the bottom right
  and the page keeps room under its last row. The search box takes the full
  width. Each order becomes a card that shows quantity, due date, priority and
  its action buttons without sideways scrolling. The column headings become a
  row of sort buttons. Explicit table roles keep the card layout a table for
  screen readers. At tablet widths the table still slides sideways, with the
  Action column pinned so its buttons stay reachable. The desktop layout is
  unchanged.
- **Date range typing (2).** A date is applied only when it is complete and its
  year is between 1900 and 2200, so the in-between years that appear while a year
  is typed are never sent. A half-typed date is treated as "not finished", not as
  "cleared", so the last valid range stays applied. A short message explains the
  problem when the field is left.
- **Counts and history (3).** Status counts move the moment a change starts and
  go back if it fails. The open order's history reloads after a change, without
  clearing the panel first.
- **Creating an order (4).** The sort, status filter, search and date range stay
  as they were. The table goes back to page 1. The new row is highlighted and
  focused when it is on the page. When it is not, the notice says whether the
  filters hide it or the current sort puts it on a later page.
- **New order form (5, 6, 7, 8).** A quantity over the limit says the maximum is
  1,000,000, in the form and in the server message. The product name keeps every
  character and shows a live counter with a clear message past 80. No priority is
  shown until the product, quantity and due date would all be accepted. A name
  that matches an existing order, ignoring capitals and extra spaces, shows a
  warning that does not block creating the order.
- **Console badge (11).** The cause could not be reproduced as an app error (see
  below). The one app-side candidate, the favicon request, was removed.
- **`aria-sort` (12).** The code was already correct. Tests now cover every
  column in both directions.

After the fixes: 366 frontend tests and 249 backend tests pass, both typechecks
are clean, and both builds succeed.

## How the output was used

I treated the AI's changes as a proposal for my review, read the diff and
test results, and approved committing and redeploying them. Two behaviour
choices were kept from the proposal:

- **Duplicate warning.** It warns but never blocks, because the same product
  can be ordered again.
- **Page after create.** The table returns to page 1 after a create, while
  keeping the sort and filters.
- **No guesses.** Claude Code did not sign in on the production site or enter
  the demo password there while applying these fixes. The production QC was
  mine, the Chrome cross-check was done with AI help, and the final hosted
  recheck after redeploy is still pending.

## Production findings

The twelve problems listed under Prompt are the findings. They are small: none
lost data or broke the main flow. Findings 1, 9 and 10 show on a phone width
and were confirmed on my real phone before the fix. Findings 2 to 4 are about
the list getting out of step with what I did.
Findings 5 to 8 are about the New order form giving too little feedback.

## Mobile layout and real-phone check

I checked the hosted app on a real phone myself, and the phone-layout finding
was the same: New order needed scrolling first, the search box was narrow and
pushed to the right, and the Priority and Action columns needed sideways
scrolling.

The AI cross-check in Chrome also used browser emulation in Responsive mode at
390 by 844 and the iPhone 16 preset at 393 by 852, so the same widths could be
checked repeatably. Emulation does not reproduce a real phone's touch handling,
browser toolbars, safe areas, scrolling feel or font rendering, so it supports
my real-phone QC rather than replacing it.

Claude Code also checked the new layout in desktop Chrome at 390, 393, 900 and
about 1,450 pixels wide against a local copy of the app, using a throwaway
local database and never the production database. After redeploy, the fixed
hosted app still needs my real-phone recheck.

## Network headers, CORS and request ids

- The hosted API answers a browser preflight request from the frontend's address
  with status 204, allows that exact origin, and allows the `Authorization`,
  `Content-Type` and `X-Request-Id` request headers. An address that is not the
  frontend's gets no CORS headers.
- The server keeps a valid request id sent by the frontend and returns it in the
  `X-Request-Id` response header and in the response `guid`. The code exposes the
  header to the browser, and the Phase 3 tests cover the correlation.
- After the Phase 5 redeploy, hosted API checks confirmed CORS and that the
  `X-Request-Id` response header matches the response envelope `guid`. A
  browser network-panel recheck during the hosted UI pass is still pending.

## Sort and edge-case findings

- **Create changed the sort.** The old behaviour forced Order ID, highest first,
  and cleared filters. The sort and filters are now kept, and a notice explains
  when the new order is not visible.
- **A half-typed year cleared the range.** In the browser, a half-typed year such
  as `0002` is read as 1902, which is not the year typed, so it counted as "not
  set" and could clear one end of the range. Then `0202` counted as a real date.
  Both are now ignored until the year is complete.
- **Deleting part of a date.** The field then reports an empty value together with
  a "bad input" flag. That no longer clears the range. Emptying a field on purpose
  still does.
- **Huge quantities.** A very large number such as `1e30` used to fail the "whole
  number" check first and got the "greater than zero" message. The maximum is now
  checked first.
- **Spaces in names.** A product with doubled spaces could not be found by the
  server's search. The search text now collapses runs of spaces.
- **Duplicate warning limits.** It asks the server's search for up to 100 orders
  that contain the typed text, so an exact match is missed only if more than 100
  other orders contain the same text. A stored name with doubled inner spaces may
  not be found. A failed lookup shows no warning.
- **`aria-sort`.** Correct for all six sortable columns, in both directions.
- **Console badge.** A reload of the production login page showed no console
  errors. A reload of the local app while signed in also showed none. The hosting
  rewrite answered `/favicon.ico` with the app's HTML page (status 200), which is
  the only app-side candidate found, so the page now declares an inline icon. A
  signed-in reload on production was not tested. Browser extensions and a slow
  first call to the hosted API remain possible outside causes.

## Redeploy result and pending checks

The Phase 5 code fixes were committed as `89beb90` and this log as
`86239e9`, then the frontend and backend were redeployed to production.
Both Vercel projects reported Ready. Hosted checks after redeploy passed for
API health, demo login, order list, search/filter/sort responses, activity
history, quantity maximum validation, CORS, request-id/guid correlation,
frontend deep link, bundle API address, inline favicon, phone-layout CSS,
and runtime error logs.

Still pending on the hosted site:

- Full browser UI flow: sign in, list, filter, search, sort, create, status
  change, Undo, Complete confirmation, and activity history.
- Phone layout on a real phone: floating New order button, search, order
  cards, sort buttons and action buttons.
- Create an order while sorted and filtered, and read the notice.
- Type a date range with the keyboard and with the date picker.
- Reload while signed in and look at the console again.
- Request headers, CORS and request ids in the browser network panel.

This log is linked from the README and the AI usage index. The pending items
above are not claimed as verified yet.
