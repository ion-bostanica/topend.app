# Designs — first release, step 1 (foundation)
Ask: Plan step 1 (foundation) of the first release: sign-in, the installable app's shell and its opening screen (docs/plans/2026-12-13-001-feat-first-release-plan.md, R1–R5, R20, R21, R77, R78).
Design base: the owner's prototype "TopEnd — app prototype", https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp (chosen as the kit on 2026-12-13)
Plan: docs/plans/2026-12-13-002-feat-first-release-step1-foundation-plan.md (D1, D2); D3–D8 are for later steps

| D-ID | screen / flow | prompt | kit page | approved | artefacts |
|---|---|---|---|---|---|
| D1 | Sign-in flow | D1-sign-in.prompt.md | https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp | 2026-12-13 | D1-sign-in/ |
| D2 | App shell and opening screen | D2-app-shell.prompt.md | https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp | 2026-12-13 | D2-app-shell/ |
| D3 | Body status model (exploration, not step 1) | D3-body-status.prompt.md | https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp | 2026-12-13 | D3-body-status/ |
| D4 | Today over the body (later step, redrawn on the owner's comment) | D4-today.prompt.md | https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp | 2026-12-13 | D4-today/ |
| D5 | Nutrition in depth (later step) | D5-nutrition.prompt.md | https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp | 2026-12-13 | D5-nutrition/ |
| D6 | Log anything from one + (later step) | D6-log.prompt.md | https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp | 2026-12-13 | D6-log/ |
| D7 | Coach by sport (later step) | D7-coach.prompt.md | https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp | 2026-12-13 | D7-coach/ |
| D8 | Connections and Settings, shorter (later step) | D8-connections-settings.prompt.md | https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp | 2026-12-13 | D8-connections-settings/ |

Each folder holds the approved page (version 1797189090-38c9). The 3D models it loads (`anatomy/*.b64.txt`, open-anatomy-3d 0.1.0, CC BY 4.0) stay in the artifact only; they are too large for the repo.

## Deviations

| D-ID | what the code does instead | authorised by | kit |
|---|---|---|---|
| D1, D2 | No in-app theme switch: the app follows the device's light or dark setting only (no settings screen in step 1) | owner, 2026-12-13 | after 2026-12-13-002-feat-first-release-step1-foundation-plan |

## Kit changes owed

- Both palettes to WCAG 2.2 AA, and more realistic 3D model colours that still meet AA for non-text contrast (owner, 2026-12-13). The D1 and D2 folders are re-copied from the fixed kit page before the step-1 wave starts.
