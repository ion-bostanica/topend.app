# First release — the owner's whole routine in seven steps

The build order is decision 10 of the first-release plan (`docs/plans/2026-12-13-001-feat-first-release-plan.md`, on the unmerged branch
`wave/first-release-step1-foundation`). Steps 2 to 7 have no plan of their own yet.

## Chain

| id | title | repository | state | predecessors | plan | debt | start | end |
|---|---|---|---|---|---|---|---|---|
| F0 | Workflow setup: CLOCKING.md and handoff log (#2) | topend.app | Done | — | — | — | 2026-12-10 | 2026-12-10 |
| F1 | Step 1 foundation live on OCI, with strategy ADRs | topend.app | Review — next | F0 | — | — |  |  |
| F2 | Go-live: deploy the API to the OCI machine from main | topend.app | Closed — folded into F1 | F0 | — | — |  |  |
| S1 | Step 1: foundation (Google sign-in, web app shell, production) | topend.app | Closed — folded into F1 | F1 | docs/plans/2026-12-13-001-feat-first-release-plan.md | — |  |  |
| S2 | Daily logging: meals, targets, medication and care | topend.app | Later | S1 | docs/plans/2026-12-13-001-feat-first-release-plan.md | — |  |  |
| S3 | Step 3: medication, supplements and care routines | topend.app | Closed — folded into S2 | S2 | docs/plans/2026-12-13-001-feat-first-release-plan.md | — |  |  |
| S4 | Garmin sleep, training and day plans | topend.app | Later | S3 | docs/plans/2026-12-13-001-feat-first-release-plan.md | — |  |  |
| S5 | Goals, habits, dependency tracking and dashboards | topend.app | Later | S4 | docs/plans/2026-12-13-001-feat-first-release-plan.md | — |  |  |
| S6 | Step 6: training and day plans | topend.app | Closed — folded into S4 | S5 | docs/plans/2026-12-13-001-feat-first-release-plan.md | — |  |  |
| S7 | Step 7: dashboards | topend.app | Closed — folded into S5 | S6 | docs/plans/2026-12-13-001-feat-first-release-plan.md | — |  |  |
