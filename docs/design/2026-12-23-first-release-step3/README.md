# Designs — medication, supplements and care routines (step 3)
Ask: step S3 of the first release (`docs/plans/2026-12-13-001-feat-first-release-plan.md`, R30 to R35, R77, R78, R82, R88) with the owner's answers of 2026-12-23.
Design base: TopEnd — UI kit, https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot, through `web/css/kit.css`
Plan: docs/plans/2026-12-23-002-feat-medication-care-plan.md (the late-copy notice of D5: docs/plans/2026-12-23-001-feat-encrypted-database-plan.md)

| D-ID | screen / flow | prompt | kit page | approved | artefacts |
|---|---|---|---|---|---|
| D1 | Today: the opening screen, its marks, as needed, earlier days | D1-today.prompt.md | https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot#step3-today | 2026-12-23 | D1-today/ |
| D2 | Plans and care: the list, stop, remove | D2-plans-and-care.prompt.md | https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot#step3-care | 2026-12-23 | D2-plans-and-care/ |
| D3 | A medication or supplement plan: new and change | D3-plan-form.prompt.md | https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot#step3-plan-new | 2026-12-23 | D3-plan-form/ |
| D4 | A care routine: new and change | D4-routine-form.prompt.md | https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot#step3-routine-new | 2026-12-23 | D4-routine-form/ |
| D5 | More with the release steps; erasing medication and care | D5-more-and-erase.prompt.md | https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot#step3-more | 2026-12-23 | D5-more-and-erase/ |

The five share one page of the kit, `docs/design/kit/step3/`, so each folder names its states there instead of holding a copy.

## Deviations

| D-ID | what the code does instead | authorised by | kit |
|---|---|---|---|
| D5 | The undo question also says how many meals were logged since the erase, and that they stay. | 2026-12-23, operator's answer | after 2026-12-23-002-feat-medication-care-plan |
