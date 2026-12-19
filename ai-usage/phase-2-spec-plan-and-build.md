# AI Usage Log: Phase 2, Design Spec, Build Plan and Build

**Date:** 19 December 2026

## Prompt

Now continue to the spec and implementation plan.

Write the design spec first, then the implementation plan. Split the work
into small tasks so I can review each finished task myself before
committing it.

Build process:
- Use subagents for implementation.
- Use separate review for each task.
- Call advisor only when needed for review or fixing decisions.
- Write tests first where practical.
- Fix review findings before closing each task.
- Keep documentation accurate.

Please keep the scope focused on the brief: list, create, and update
production orders, with priority score and activity history as supporting
features.

## AI response

### Plan in my own words

Write a design spec, split implementation into 14 tasks, build backend
first, then frontend, then deployment settings and README.

### What was produced

1. Backend scaffold, response envelope, and middleware.
2. Order status rules.
3. Date handling and priority scorer.
4. Validation schemas.
5. Database schema and repositories.
6. JWT authentication.
7. Order list with priority paging.
8. Create order, status update, and history.
9. Frontend scaffold, API client, auth, and login.
10. Orders store.
11. Dashboard shell, top-priority panel, and orders table.
12. Dialogs, detail panel, and score preview.
13. Screen states and notice bar.
14. Deployment settings, README, and documentation.

### What is risky or missing

- Each task must stay small enough for me to review before committing.
- Priority paging must stay correct when filters, search, and sorting are
  used together.
- Small issues left for later must be recorded clearly as limitations.
- Deployment and real-phone testing still need separate verification.

### Decisions you still have to make

- Final score weight after reviewing real behavior.
- Whether to deploy and verify on a real phone.
- Final repository and submission steps.

## Build and review round

Each build task had tests, implementation, and review. Review findings
were fixed before the task was closed. I reviewed each finished task
myself before committing it.

Important review points:
- Backend status transition rules.
- Frontend state handling for loading, empty, error, and rollback.
- Priority score explanation and selected-order detail.
- Activity history for status changes.

## Change after the build: Reopen removed

After reviewing the status flow, I decided Completed should stay final.
Reopen was removed because it does not follow the brief status flow. The
brief only needs Pending, In Progress, and Completed, so Completed stays
final.

The final rule is: Completed is final. There is no Reopen action and no
transition out of Completed.

## How the output was used

The spec became the guide for building. The plan became the task sequence.
Review findings were fixed during the build, small issues left for later
were recorded as limitations, and the final dashboard stayed focused on
the brief: list, create, and update production orders.
