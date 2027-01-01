# First release — the owner's whole routine in seven steps

The build order is decision 10 of the first-release plan (`docs/plans/2026-12-13-001-feat-first-release-plan.md`). Step 2 is built and
described in `docs/specs/topend.md`; its own plan was removed when it merged. Step 3 was approved in `docs/storms/2026-12-23-first-release-step3-care/`, built with two plans (encryption #38, then care #41) and accepted by the owner on 2026-12-25; it is described in `docs/specs/topend.md` too. Step 4 was approved in `docs/storms/2026-12-28-first-release-step4-garmin/` built with two plans (the connection to Garmin #44, its Body Battery fix #48, then the screen and the calorie target #50) and accepted by the owner on 2026-12-29; it is described in `docs/specs/topend.md` as well. Step 5 was approved in `docs/storms/2026-12-30-first-release-step5-goals/` on 2026-12-30, built with two plans (weigh-ins, goals and habits #56, then dependency tracking #61) and accepted by the owner on 2026-12-31; it is described in `docs/specs/topend.md` as well. Steps 6 and 7 have no plan of their own yet.

## Chain

| id | title | repository | state | predecessors | plan | debt | start | end |
|---|---|---|---|---|---|---|---|---|
| F0 | Workflow setup: CLOCKING.md and handoff log (#2) | topend.app | Done | — | — | — | 2026-12-10 | 2026-12-10 |
| F1 | Strategy, MongoDB persistence and Sport Hub connector decisions | topend.app | Review | F0 | — | — | | |
| F2 | Go-live: deploy the API to the OCI machine from main | topend.app | Review | F0 | — | — | | |
| S1 | Step 1: foundation (Google sign-in, web app shell, production) | topend.app | Doing | F1 | docs/plans/2026-12-13-001-feat-first-release-plan.md | — | | |
| S2 | Step 2: meals and targets | topend.app | Done | S1 | docs/plans/2026-12-13-001-feat-first-release-plan.md | — | 2026-12-22 | 2026-12-23 |
| S3 | Step 3: medication, supplements and care routines | topend.app | Done | S2 | docs/storms/2026-12-23-first-release-step3-care/README.md | — | 2026-12-23 | 2026-12-25 |
| S4 | Step 4: Garmin sleep and training | topend.app | Done | S3 | docs/storms/2026-12-28-first-release-step4-garmin/README.md | — | 2026-12-28 | 2026-12-29 |
| S5 | Step 5: goals, habits and dependency tracking | topend.app | Done | S4 | docs/storms/2026-12-30-first-release-step5-goals/README.md | — | 2026-12-29 | 2026-12-31 |
| S6 | Step 6: training and day plans | topend.app | Doing | S5 | docs/storms/2026-12-31-first-release-step6-plans/README.md | — | 2026-12-31 | |
| S7 | Step 7: dashboards | topend.app | Planned | S6 | docs/plans/2026-12-13-001-feat-first-release-plan.md | — | | |
