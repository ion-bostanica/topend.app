# Designs — goals, habits and dependency tracking (step 5)
Ask: step S5 of the first release (`docs/plans/2026-12-13-001-feat-first-release-plan.md`, R41 to R47, R80) with the owner's answers of 2026-12-29 and 2026-12-30 (`docs/storms/2026-12-30-first-release-step5-goals/answers.md`).
Design base: TopEnd — UI kit, https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot, through `web/css/kit.css`
Plan: `docs/plans/2026-12-30-001-feat-weigh-ins-goals-habits-plan.md`, then `docs/plans/2026-12-30-002-feat-dependency-tracking-plan.md`

| D-ID | screen / flow | prompt | kit page | approved | artefacts |
|---|---|---|---|---|---|
| D1 | Goals: the weight, the goals, the habits, one goal, one habit | D1-goals.prompt.md | https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot#step5-goals | 2026-12-30 | D1-goals/ |
| D2 | Log a weight, a number or a session; make and change a goal or a habit | D2-log-and-set-up.prompt.md | https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot#step5-goal-new | 2026-12-30 | D2-log-and-set-up/ |
| D3 | Dependency tracking: stop, cut down, log a use, set up | D3-dependency-tracking.prompt.md | https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot#step5-track | 2026-12-30 | D3-dependency-tracking/ |
| D4 | Today, More, Settings and erase, Nutrition's weight, the menu | D4-today-more-settings.prompt.md | https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot#step5-today | 2026-12-30 | D4-today-more-settings/ |

The four share one page of the kit, `docs/design/kit/step5/`, so each folder names its states there instead of holding a copy.

## Deviations

| D-ID | what the code does instead | authorised by | kit |
|---|---|---|---|
| D1 | After its last day a number to keep is held against its target: "The average at the end was 7:25 h. The target was 7:30 h.", or with the minutes between them; the drawing named the line and gave the distance as hours | Ion Bostanica, 2026-12-31 (step 5 accepted) | pending |
| D1 | A typed goal without a recent entry at its last day says "The last entry up to <day> is from <day>, more than 30 days before it." | Ion Bostanica, 2026-12-31 (step 5 accepted) | pending |
| D1 | In the list a goal that says Reached shows a full level, also when it was reached against the line's average | Ion Bostanica, 2026-12-31 (step 5 accepted) | pending |
| D1 | Values after a goal's last day are left out of its chart | Ion Bostanica, 2026-12-31 (step 5 accepted) | pending |
| D1 | A weight that waits names its day, "Weight, 79.6 kg, today" | Ion Bostanica, 2026-12-31 (step 5 accepted) | pending |
| D1 | When the source stopped and enough days up to the last one count, a goal keeps Reached or Not reached (R142); the drawing's rule showed No new data | Ion Bostanica, 2026-12-31 (step 5 accepted) | pending |

The drawing files hold these rows since 2026-12-31, and the comparison tests check them. They stay `pending` until the kit page is published again: it belongs to another Claude account than the session that wrote them (the owner's answer of 2026-12-31: update the files, publish later).
