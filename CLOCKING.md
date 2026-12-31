# CLOCKING.md — workflow config for this repo

Read by the `nft-workflow` skills (clock-in, clock-out, bugfix, triage, daily-summary,
clickup-sync). One table, no prose. Write `none` when a row does not apply — never delete a row.
Full reference: docs/CLOCKING.md in the claude-workflow repo.

| Key | Value |
|---|---|
| `project` | `TopEnd` |
| `repo` | `ion-bostanica/topend.app` |
| `handoff_log` | `docs/handoffs/handoff-log.md` |
| `feedback_ui` | none |
| `feedback_unblock` | none |
| `email_terms` | none |
| `chat_room` | none |
| `chat_room_decisions` | none — a personal project with no team chat room; decisions are recorded as ADRs in the repo |
| `chat_channels` | none |
| `issues_extra` | none |
| `review_skill` | `compound-engineering-review` |
| `local_tests` | `(cd api && ./mvnw -q compile)` |
| `local_slot` | `local` |
| `preview` | none — PRs are tested locally (`cd api && ./mvnw spring-boot:run`) |
| `stack_infra` | none |
| `stack_lane` | none |
| `stack_lane_env` | none |
| `stack_ports` | none |
| `stack_lanes_max` | `2` |
| `wave_units_max` | `3` |
| `local_tests_lane` | none |
| `app_driver` | none — no feature map or app driver yet |
| `ci_spill` | none |
| `ci_runner` | `ubuntu-latest` — pull-request checks run on GitHub-hosted runners (`.github/workflows/ci.yml`), and so do the weekly quality checks (`.github/workflows/quality.yml`); the repository is public, so a fork's pull request never runs on the Oracle machine. Only the deploy workflow (push to `main`) runs on `[self-hosted, oci]` |
| `code_graph` | `on` |
| `domain_model` | `docs/dbml/nutrition.dbml docs/dbml/care.dbml docs/dbml/wearable.dbml docs/dbml/goals.dbml docs/dbml/dependency.dbml docs/architecture/workspace.dsl · debt ion-bostanica/topend.app tech-debt` |
| `design_system` | none — no kit yet; one is designed in the design-kit step |
| `design_kit` | https://claude.ai/artifact/L6eRiLGvsPF2QDHgdnBRot — "TopEnd — UI kit", private to the owner, put together by `docs/design/kit/build.sh`; since 2026-12-23 it replaces the owner's prototype "TopEnd — app prototype" (https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp), which stays as a frozen copy |
| `functional_spec` | `docs/specs/topend.md` (product vision: `docs/FUNCTIONAL_SPEC.md`) |
| `store_apple` | none |
| `store_play` | none |
| `store_listing` | none |
| `deploy_prod` | automatic: `deploy.yml`; evidence = a green `deploy.yml` run on `main` whose Health check step prints `/actuator/health reports UP` (runbook: `deployment/README.md`) |
| `prod_url` | none — set by the go-live PR |
| `prod_test_login` | none |
| `secrets_vault` | none — a personal project outside the platform: secrets live in GitHub environment secrets and the host env file |
| `secrets_vault_general` | none — a personal project outside the platform; no Azure Key Vault |
| `tenant` | none — a personal project outside the platform (not platform, rebath or wesurv) |
| `secrets_tenant_vaults` | none |
| `secrets_1password_vault` | none |
| `prod_read` | none |
| `clickup_list` | none |
| `clickup_space` | none |
| `clickup_assignee` | `me` |
| `clickup_sync_list` | none |
| `clickup_sync_home` | none |
| `summary_to` | none |
