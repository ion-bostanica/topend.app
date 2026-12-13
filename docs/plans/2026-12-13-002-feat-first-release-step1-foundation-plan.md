---
title: First release, step 1 — foundation - Plan
type: feat
date: 2026-12-13
origin: docs/plans/2026-12-13-001-feat-first-release-plan.md
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: ce-brainstorm
execution: code
design_manifest: docs/design/2026-12-13-first-release-step1/README.md
---

# First release, step 1 — foundation - Plan

## Goal Capsule

- **Objective:** the owner signs in with Google at one production address, on a phone and a laptop, installs TopEnd and sees its shell; nobody else gets past the sign-in, in the app or at the service; the production database runs with its own credentials and encryption; every pull request runs the checks.
- **Authority:** the requirements in `docs/plans/2026-12-13-001-feat-first-release-plan.md` (decisions 1–23) win over this plan; the approved exports in `docs/design/2026-12-13-first-release-step1/D1-sign-in/` and `D2-app-shell/` win on looks; ADR 0007 and ADR 0008 stand. This plan is a separate file: the requirements document stays requirements-only and covers all seven steps.
- **Stop conditions:** stop and ask when a unit would save a record, send a record to an AI provider, open an `/api` path without the owner's sign-in or any path beyond the open list in KTD5, or depart from the approved export.
- **Execution profile:** one pull request, run by the wave driver; units in one layer touch disjoint files.
- **Tail:** one pull request. The owner runs the go-live runbook on the Oracle machine and signs in with Google where Operator steps say so; the session drives every other Operator step.

## Product Contract

### Summary

Step 1 puts TopEnd's frame in place before any routine part: Google sign-in that admits only the owner, the installable app's shell and opening screen as approved in D1 and D2, a production database with its own credentials and encrypted storage, checks on every pull request, and the documents the requirements say step 1 updates (a sign-in ADR, the functional spec's amendment, the strategy, the C4 model).

### Problem Frame

The service at `api/` answers every caller: nothing checks who sends a meal photo or a meal. There is no app in front of it, no pull request runs a check, and the database that ADR 0007 chose has no production setup. Every later step saves health records, so the gate and the store come first.

### Requirements

Requirement numbers are the origin document's. Each line is that requirement narrowed to what step 1 delivers.

**Access and sign-in**

- R1. The app shall be one installable web app that works on a phone and on a laptop from one address.
- R2. When a signed-out person opens the app, the app shall send them to Google sign-in and bring them back signed in.
- R3. If the signed-in Google account is not the owner's, then the app shall refuse access, save nothing for that account, and offer to sign out or sign in with another account.
- R65. The service shall recognise the owner only by the account identifier Google issues (`sub`), read from the deployment's configuration and never from the repository, and never by email or name.
- R4. If a request to an `/api` path does not carry the owner's TopEnd session, then the service shall refuse it with 401, whatever the app does; only the paths KTD5 lists stay open.
- R5. If Google sign-in cannot be reached, then the app shall say that sign-in is unavailable and offer to try again.

**Saved data**

- R11. The repository, its test data and its articles shall hold no real personal or health data.
- R12. The AI providers' keys, the Google client's secret and the database credentials shall be kept in a secret store, never in a repository file and never shown or logged.
- R67. The production database shall require a sign-in of its own, be reachable only by the TopEnd service, and keep its data and its backups encrypted at rest. (after merge)

R12 in step 1 adds the Google client's secret and the database credentials to the AI keys already kept; the Garmin sign-in is step 4's.

**Step 1: foundation**

- R20. When step 1 is live, the owner shall be able to sign in at the production address on a phone and on a laptop, install the app and see its shell. (after merge)
- R21. The app's menu shall show only the parts that are built, which in step 1 is the opening screen and the account area.
- R77. While step 3 is not live, the app shall open on the newest built part, which in step 1 is the opening screen.
- R78. If the installed app opens with no connection, or the service does not answer, then the app shall show its shell and say which of the two it is.
- R22. Every pull request shall run the project's checks before merge, and the service shall answer a health check without a sign-in.
- R69. The strategy (`STRATEGY.md`) shall state an owner-only first release, one article per step, and the three measures as confirmed.

**Design and building in public**

- R63. The app shall follow the device's light or dark setting with the approved kit's two palettes, both meeting WCAG 2.2 AA, matching the D1 and D2 exports.
- R64. When step 1 is live, the owner shall publish one article about it, tied to a tag in the repository. (after merge)

### Acceptance Examples

- AE1. **Covers R3, R4.** Given a person with a Google account that is not the owner's, when they open TopEnd and sign in, then they see "This TopEnd belongs to someone else" and no record exists for them, and a request sent straight to the service with that account's sign-in is refused.
- AE11. **Covers R65.** Given an account that is not the owner's but carries the owner's email address, when it signs in, then it is refused.
- AE13. **Covers R4.** Given a Google ID token issued for another application's client, when it is sent to the service as `Authorization: Bearer`, then the service answers 401.
- AE14. **Covers R78.** Given the app is installed and the phone is offline, when the owner opens it, then the shell shows with "No connection" and nothing pretends to load.

### Scope Boundaries

- Saving, export and erasure of records (R6 to R9, R66, R68) start with step 2, the first step that saves a record; step 1 saves nothing, so there is nothing to export or erase. Step 1 provides the database they will use.
- Unsent captures kept on the device (R78's capture half) are step 2's. The export's "Unsent captures" state is a design preview, and step 1 ships no "Not sent yet" code.
- No reminders, no notifications, no settings screen, no in-app theme switch: the app follows the device's setting.
- design-gated: D3 Body status model
- design-gated: D4 Today over the body
- design-gated: D5 Nutrition in depth
- design-gated: D6 Log anything from one +
- design-gated: D7 Coach by sport
- design-gated: D8 Connections and Settings
- debt: ConsumptionService.java:18-19 in-memory (step 2)
- debt: compose.yaml:5-6 unauthenticated published mongo
- debt: CLOCKING.md:20 local_tests only compiles

### Dependencies / Assumptions

- The go-live pull request (`feat/go-live-oci`, PR 3) is not merged, and only the owner decides when it merges. U4 changes its files (`docker-compose.prod.yml`, `api/Dockerfile`, `.github/workflows/deploy.yml`, `deployment/README.md`), so the wave branch merges `origin/feat/go-live-oci` in before U4 runs, and the step-1 pull request merges only after PR 3 is merged (its item waits on it with `--after pr:3`).
- Operator steps 1 to 4 are done before the step-1 pull request merges: merging deploys at once, and the service refuses to start without the owner setting. Steps 2 to 4 run while the item waits on PR 3.
- The branch also stacks on PR 4 (`docs/strategy-and-persistence-adr`), which holds the requirements document and ADR 0007/0008; it targets `main` once PR 4 merges.
- The kit fix the owner asked for on 2026-12-13 (both palettes to WCAG 2.2 AA, more realistic 3D model colours) lands in the D1 and D2 exports before the wave starts; U2 and U3 build from the fixed exports.
- Google's sign-in and its published keys are reachable from the Oracle machine.
- The owner's Google account identifier is read once during Operator step 3 and stored as deployment configuration, not in the repository.

## Placement

Verdict: placed. Owner TopEnd (standalone, ADR-0008; no ownership registry).
Where: api/src/main/java/app/topend/api/security/ (SecurityWebFilterChain + JWT validator: Google issuer, audience = TopEnd client ID, sub = owner ID from config; only /actuator/health open; add spring-boot-starter-oauth2-resource-server); Mongo config via env in application.yaml (no repositories in step 1); new production compose (mongo with credentials, encrypted volume, no published port, backup job); web/ beside api/, same origin; .github/workflows/ci.yml (./mvnw verify + web build); docs/adr/0009-google-sign-in.md, FUNCTIONAL_SPEC.md (P1, P5, NFR-1/2/3/10, FR-ADD-2), STRATEGY.md, workspace.dsl. No DBML change.
Reuse: api/pom.xml:42 actuator, :46 reactive mongo; api/compose.yaml:1-6; application.yaml:1-24; NutritionController.java:34,46 (protected, unchanged); ExtractionAgentIT.java:23 (skips without FDC_API_KEY); NutritionControllerTest.java (add authed/refused cases).
Debt: ConsumptionService.java:18-19 in-memory (step 2); compose.yaml:5-6 unauthenticated published mongo; NutritionController.java:23 everything open (closed by step 1); workspace.dsl:13,18,33,39,43 stale; ADR-0007 refers to a production compose that doesn't exist; CLOCKING.md:20 local_tests only compiles.
Open for planning: how web/ is served beside the API; resource-server ID tokens vs server-side session.

The two open questions are answered in KTD1 and KTD2. KTD1 replaces the resource-server wording in **Where** (JWT validator, `spring-boot-starter-oauth2-resource-server`) with a server-side session through `spring-boot-starter-security-oauth2-client`; the folder stays `api/src/main/java/app/topend/api/security/`. KTD5 widens "only /actuator/health open" to the shell's static files and the sign-in endpoints. Files outside the **Where** folders: U4 edits the go-live pull request's deploy files (`api/Dockerfile`, `.github/workflows/deploy.yml`, `deployment/`) and adds a root `.dockerignore`, because the production compose cannot change without them; U5 edits `CLOCKING.md` because its `ci_runner` row contradicts KTD6.

## Planning Contract

### Key Technical Decisions

- KTD1. **Sign-in is a server-side session, not a bearer ID token.** The service runs Google's authorization-code sign-in (`oauth2Login`) and keeps the session in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie, with a cookie-to-header CSRF token for every state-changing call. A Google ID token lasts an hour and its silent renewal does not work reliably in an installed iPhone app, so "Your sign-in has ended" would show hourly (P3×I2 = 6); the session keeps the owner signed in and no page script can read it. The session's idle timeout and the cookie's Max-Age are both 30 days, so the installed app stays signed in between uses. Accepted: the session lives in memory, so each deploy asks the owner to sign in again until step 2 stores sessions (P2×I1 = 2, owner's choice on 2026-12-13); Spring's in-memory store holds at most 10,000 sessions and every anonymous sign-in start takes one, so a flood could block the owner's sign-in until those expire, which the runbook's Cloudflare rate limit answers. Architect pass, 2026-12-13.
- KTD2. **The service serves the web app from its own jar.** Maven copies `web/` into the jar's `static` folder; one container answers both the app and `/api` at one address behind the existing Cloudflare Tunnel. No cross-origin set-up, one image, one deploy (P1×I1 = 1). Rejected: a Caddy container (P1×I2 = 2) and Cloudflare Pages (P2×I2 = 4).
- KTD3. **The web app is plain HTML, CSS and ES modules with no bundler or framework,** taken from the approved export: its tokens for both palettes, type scale and components move into `web/css/kit.css`, its sign-in and shell screens into modules, and the Geist font is served from `web/fonts/`. A hand-written service worker caches the shell under `topend-<commit>`, where Maven writes the build's commit into `sw.js`, and never caches `/api` or the sign-in paths. UI tests use Playwright with `@axe-core/playwright`, the only Node dependencies, run against the static files with `/api` mocked.
- KTD4. **The owner check runs twice.** At sign-in, a Google account whose `sub` differs from `topend.owner-sub` fails the sign-in: no session is saved, nothing is stored, and the browser returns to the refused state (R3, R65). On every `/api` request the session's `sub` is compared again, as defence in depth should a session ever be created another way (R4). The service refuses to start when `topend.owner-sub` is empty. It uses Spring's built-in Google provider, not issuer discovery, so it starts when Google cannot be reached.
- KTD5. **`/api` answers 401, never a redirect,** and every REST controller moves under `/api` through one path-prefix rule, so `NutritionController` stays unchanged. Open without a session: the shell's static files (`/`, `/index.html`, `/css/**`, `/js/**`, `/fonts/**`, `/icons/**`, `/sw.js`, `/manifest.webmanifest`), the sign-in endpoints (`/oauth2/**`, `/login/**`) and `/actuator/health`; everything else needs the owner's session. Every response carries a Content-Security-Policy: `default-src 'self'`, `connect-src 'self' https://accounts.google.com`, `form-action 'self' https://accounts.google.com`, `frame-ancestors 'none'`.
- KTD6. **Pull-request checks run on GitHub's own runners, never on the Oracle machine.** The repository is public, so a fork's pull request would run its code on the production machine. Only `deploy.yml` (push to `main`) stays on `[self-hosted, oci]`.
- KTD7. **The production database is a `docker.io/library/mongo:8` container in the production compose,** with a root user for set-up and a `topend` user with read-write on one database (`authSource` that database), on a bind mount under `/srv/topend` on the VM's disk. Oracle Cloud encrypts that disk and its backups at rest with Oracle-managed keys, which meets R67 and restarts unattended (P1×I2 = 2, owner's choice on 2026-12-13). Rejected: a LUKS volume unlocked by passphrase (P3×I2 = 6: production stays down after every Oracle maintenance reboot until the owner unlocks it) and a customer-managed key in OCI Vault (P2×I1 = 2: one more runbook section for no gain in step 1). A nightly backup, a one-shot compose service run by a `systemd --user` timer, writes compressed dumps to `/srv/topend/backups` and keeps seven. No port is published. Swagger UI and the API docs are off in production.

### Risks

- Spring Security 7's reactive form of the single-page-app CSRF set-up and the Boot 4 starter names are checked against their reference docs when U1 starts; a difference changes code, not this plan. U4's full-context test proves the CSRF hand-off across the seam.
- Google sign-in in an installed iPhone app returns through a full-page redirect, and iOS may finish it outside the installed app. Operator step 5 is the proof. If the installed app cannot finish sign-in, the owner uses the address in Safari on the phone, R20's install half is recorded as not met, and a follow-up item is opened before step 2.
- Backups stay on the same machine. An off-machine copy is due when step 2 saves the first record.
- Mongo applies the root and `topend` passwords only on its first start with an empty data folder; the runbook says how to change the `topend` password afterwards.

## Implementation Units

### Unit Index

| U-ID | title | files touched | depends-on | turns |
|---|---|---|---|---|
| U1 | Owner-only Google sign-in in the service | `api/pom.xml`, `api/src/main/resources/application.yaml`, `api/src/main/java/app/topend/api/security/`, `api/src/test/java/app/topend/api/security/`, `api/src/test/java/app/topend/api/nutrition/NutritionControllerTest.java`, `api/src/test/resources/config/application.yaml` | none | 50–80 |
| U2 | App frame and sign-in screen (D1) | `web/index.html`, `web/css/kit.css`, `web/fonts/`, `web/js/app.js`, `web/js/signin.js`, `web/package.json`, `web/package-lock.json`, `web/playwright.config.js`, `web/tests/signin.spec.js` | none | 40–70 |
| U3 | Shell, opening screen and install (D2) | `web/index.html`, `web/css/kit.css`, `web/js/app.js`, `web/js/shell.js`, `web/sw.js`, `web/manifest.webmanifest`, `web/icons/`, `web/tests/shell.spec.js`, `web/tests/offline.spec.js` | U2 | 45–75 |
| U4 | Service serves the app; production database | `api/pom.xml`, `api/Dockerfile`, `.dockerignore`, `docker-compose.prod.yml`, `deployment/mongo-init.js`, `deployment/env.prod.example`, `deployment/topend-backup.service`, `deployment/topend-backup.timer`, `deployment/README.md`, `.github/workflows/deploy.yml`, `api/src/test/java/app/topend/api/StaticShellTest.java` | U1, U3 | 40–70 |
| U5 | Pull-request checks and step-1 records | `.github/workflows/ci.yml`, `docs/adr/0009-google-sign-in.md`, `STRATEGY.md`, `docs/structurizr/workspace.dsl`, `CLOCKING.md` | none | 30–55 |

Waves: U1, U2 and U5 run at once; then U3; then U4.

### U1. Owner-only Google sign-in in the service

- **Goal:** the service admits only the owner's Google account, checks it on every `/api` request, and leaves only the KTD5 paths open.
- **Requirements:** R2, R3, R4, R5, R12, R22, R65
- **Dependencies:** none
- **Files:** `api/pom.xml` (add `spring-boot-starter-security-oauth2-client` and `spring-boot-starter-security-test`), `api/src/main/resources/application.yaml` (Google registration from `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, `topend.owner-sub` from `TOPEND_OWNER_SUB`, session idle timeout and cookie Max-Age of 30 days, placeholders only), `api/src/main/java/app/topend/api/security/SecurityConfig.java`, `api/src/main/java/app/topend/api/security/OwnerOidcUserService.java`, `api/src/main/java/app/topend/api/security/SignInHandlers.java`, `api/src/main/java/app/topend/api/security/MeController.java`, `api/src/main/java/app/topend/api/security/ApiPathPrefix.java`, `api/src/test/java/app/topend/api/security/SecurityConfigTest.java`, `api/src/test/java/app/topend/api/security/OwnerOidcUserServiceTest.java`, `api/src/test/java/app/topend/api/nutrition/NutritionControllerTest.java` (`@Import(SecurityConfig.class)`), `api/src/test/resources/config/application.yaml` (invented test values only)
- **Approach:** a `SecurityWebFilterChain` per KTD1, KTD4 and KTD5, with the CSP header. `OwnerOidcUserService` wraps the default OIDC user service and fails the sign-in on a foreign `sub`. `SignInHandlers` sends the browser to `/` after success, to `/?signin=refused` after a foreign account (the email shown on the refused screen travels in a 60-second `te_refused` cookie the app deletes on read, never in the address and never on the server), to `/` when Google returns `error=access_denied` (the person cancelled), and to `/?signin=unavailable` when the code exchange with Google fails; a refused sign-in is logged without its email or `sub`. An authorization-request resolver adds `prompt=select_account` when asked for another account. `GET /api/me` returns the signed-in email. `POST /logout` ends the session and answers 204, no redirect. Writes the sign-in lines of the functional spec.
- **Patterns to follow:** `api/src/test/java/app/topend/api/nutrition/NutritionControllerTest.java` (`@WebFluxTest` with `WebTestClient`); Spring Security's `mockOidcLogin()` and `csrf()` mutators.
- **Turns:** 50–80.
- **Test scenarios:**
  - Unsigned `GET /api/me` answers 401 with no redirect; unsigned `GET /actuator/health` answers 200.
  - An OIDC login whose `sub` equals the owner setting gets 200 from `/api/me` with its email.
  - An OIDC login with another `sub` and the owner's email gets 401 on `/api/me` and on `POST /api/nutrition/consumptions` (AE1, AE11).
  - A request carrying `Authorization: Bearer` with an ID token for another client gets 401 (AE13).
  - `OwnerOidcUserService` throws on a foreign `sub` and returns the user on the owner's.
  - The failure handler redirects a foreign account to `/?signin=refused`, `error=access_denied` to `/` and a token-exchange failure to `/?signin=unavailable`; in each case no security context is saved, so the next `/api/me` with the same cookie answers 401, and the log line holds no email or `sub`.
  - `POST /api/nutrition/consumptions` as the owner without a CSRF token is refused; with it, created.
  - `POST /logout` as the owner answers 204 and the next `/api/me` answers 401.
  - The session cookie carries a Max-Age of 30 days.
  - `GET /` carries the Content-Security-Policy header of KTD5.
  - The authorization request for another account carries `prompt=select_account`.
  - The context fails to start with an empty owner setting.
  - Existing photo and consumption tests pass under `/api` as the owner.
- **Verification:** `(cd api && ./mvnw -B verify)` passes in the slot queue; when a request to an `/api` path carries no owner session, the service shall answer 401 (R4).

### U2. App frame and sign-in screen (D1)

- **Goal:** the web app's frame and the sign-in screen in all five designed states and both palettes, matching the D1 export.
- **Requirements:** R1, R2, R3, R5, R63
- **Dependencies:** none
- **Design:** D1
- **Files:** `web/index.html`, `web/css/kit.css` (the export's tokens for both palettes under `prefers-color-scheme`, type scale, the components D1 and D2 use, `@font-face` for Geist), `web/fonts/` (Geist woff2, OFL), `web/js/app.js` (start-up: `GET /api/me`, routing between sign-in and shell, a polite live region, `fetch` wrapper that adds the CSRF header and turns a 401 into "Your sign-in has ended"), `web/js/signin.js`, `web/package.json` (Playwright and `@axe-core/playwright`), `web/package-lock.json`, `web/playwright.config.js` (serves `web/` with `python3 -m http.server`), `web/tests/signin.spec.js`
- **Approach:** lift markup, copy and styles from the export's `#signin` screen, without the export's state switcher, theme switch and sample-data rail; the day ring is the sign-in art. "Continue with Google" first checks the connection (`navigator.onLine` and a `no-cors` request to `https://accounts.google.com`) and then goes to `/oauth2/authorization/google`; "Use another account" adds `prompt=select_account`. While `/api/me` has not answered, the screen shows "Signing you in…". The app tells "signed out" from "sign-in ended" by a local flag set after a successful `/api/me` and cleared on sign-out. Emails are written with `textContent`. No inline scripts or styles, so the KTD5 policy holds.
- **Turns:** 40–70.
- **Test scenarios:**
  - Start-up: `/api/me` delayed → "Signing you in…" in the live region, no shell skeleton.
  - Signed out (default): `/api/me` mocked 401 and no flag → wordmark, the day ring, "Your routine, on one timeline.", "Continue with Google", the small print.
  - Signing in: after the tap the button shows busy and the browser heads to `/oauth2/authorization/google`.
  - Refused: `/?signin=refused` with a `te_refused` cookie → "This TopEnd belongs to someone else", the email, "Use another account" and "Sign out"; the cookie is gone afterwards; the longest sample email wraps inside the card at 375.
  - Refused, "Sign out": no server call; the cookie is deleted, `?signin=refused` leaves the address and the signed-out state shows.
  - Sign-in unavailable: offline or `/?signin=unavailable` → "Sign-in is unavailable right now" and "Try again".
  - Sign-in ended: flag set and `/api/me` mocked 401 → "Your sign-in has ended" and "Continue with Google".
  - Keyboard and access: focus order wordmark → button → small print; every control has an accessible name; targets at least 44 px; reduced motion shows no animation.
  - Both palettes: each state under `colorScheme: 'dark'` and `'light'` passes `@axe-core/playwright` with WCAG 2.2 AA tags and no violations.
- **Verification:** `(cd web && npm ci && npx playwright install chromium && npx playwright test tests/signin.spec.js)` passes; each of the five states is compared side by side with the D1 export (`docs/design/2026-12-13-first-release-step1/D1-sign-in/index.html#signin`, state picker) at 375, 390 and 1440 in both palettes in the browser pane, and any difference is fixed or recorded as a deviation row in the manifest; the app shall meet WCAG 2.2 AA in both palettes (R63).

### U3. Shell, opening screen and install (D2)

- **Goal:** the signed-in shell, the step-1 opening screen, the install cards and the offline notice, matching the D2 export.
- **Requirements:** R1, R21, R77, R78, R63
- **Dependencies:** U2
- **Design:** D2
- **Files:** `web/index.html` (manifest link, `theme-color` per colour scheme, service-worker registration), `web/css/kit.css`, `web/js/app.js`, `web/js/shell.js`, `web/sw.js` (cache name `topend-@build.commit@`), `web/manifest.webmanifest`, `web/icons/` (192, 512 and maskable 512 PNGs drawn from the export's wordmark), `web/tests/shell.spec.js`, `web/tests/offline.spec.js`
- **Approach:** lift the export's `#home` screen: greeting by time of day, "TopEnd is set up. Meals and targets come next.", the day ring with its caption, "The first release" heading and the seven-step strip labelled Live, Next and Ahead, and the account area with "Sign out" (`POST /logout`, then the signed-out state). The menu holds only the opening screen and the account area; the export's "Later steps" and "Unsent captures" states are design previews and ship no code. The shell skeleton shows only after `/api/me` answers 200; a route change moves focus to the screen's heading. `sw.js` serves from its cache only the shell files and navigations to `/`, and sends `/api/**`, `/oauth2/**`, `/login/**` and `/logout` to the network. When `/api/me` cannot be reached the shell shows "No connection. Nothing is sent until you’re back online." (offline) or "TopEnd can’t reach its server." with "What you capture waits on this device." and "Try again" (online); the `online` event asks `/api/me` again and clears the notice. Install: the `beforeinstallprompt` card with "Install" and "Not now"; on iPhone Safari the export's "Install TopEnd" card with "Share → Add to Home Screen" and "Not now"; no card when running standalone; "Not now" is kept in `localStorage`. The export's curly apostrophes stay. Safe-area insets pad the shell. Writes the shell lines of the functional spec.
- **Turns:** 45–75.
- **Test scenarios:**
  - Opening screen (default): `/api/me` mocked 200 → greeting, the sentence, the day ring and caption, "The first release", the strip with Foundation live and Meals and targets next.
  - Loading: `/api/me` answers 200 after a delay → the skeleton shows only after the 200, then the opening screen.
  - No connection: offline context after one online visit → shell from the cache with "No connection. Nothing is sent until you’re back online.", nothing loading (AE14); going back online clears it after `/api/me` answers.
  - Service unreachable: online, `/api/me` aborted → "TopEnd can’t reach its server." and "Try again"; "Try again" asks again.
  - Install offered: a dispatched `beforeinstallprompt` → card; "Not now" hides it and it stays hidden after reload.
  - Install hint on iPhone: iPhone Safari user agent, no prompt → the "Install TopEnd" card; standalone display mode → no card.
  - Account open: the account area shows the email; the longest sample email wraps; "Sign out" posts `/logout` with the CSRF header and returns to the signed-out screen; a reload then shows signed out, not "Your sign-in has ended".
  - Menu: only built parts show (R21); the app opens on the opening screen (R77); focus lands on the screen's heading.
  - Access: every control has an accessible name and a 44 px target; reduced motion stills the day ring; status changes reach the live region; both palettes pass `@axe-core/playwright` (WCAG 2.2 AA).
  - The service worker never answers an `/api`, `/oauth2`, `/login` or `/logout` request from its cache.
- **Verification:** `(cd web && npm ci && npx playwright install chromium && npx playwright test)` passes; each state is compared side by side with the D2 export (`docs/design/2026-12-13-first-release-step1/D2-app-shell/index.html#home`, state picker) at 375, 390 and 1440 in both palettes in the browser pane, and any difference is fixed or recorded as a deviation row in the manifest; if the installed app opens with no connection, then the app shall show its shell and say so (R78).

### U4. Service serves the app; production database

- **Goal:** one image serves the app and the API, and production runs it beside an authenticated, encrypted, backed-up MongoDB.
- **Requirements:** R1, R12, R22, R67
- **Dependencies:** U1, U3
- **Files:** `api/pom.xml` (resources: `../web` into `static`, leaving out the web tests and Node files; filtering on `sw.js` only, `build.commit` from a `GIT_SHA` build argument), `api/Dockerfile` (build context the repository root, `ARG GIT_SHA`), `.dockerignore`, `docker-compose.prod.yml`, `deployment/mongo-init.js`, `deployment/env.prod.example`, `deployment/topend-backup.service`, `deployment/topend-backup.timer`, `deployment/README.md`, `.github/workflows/deploy.yml`, `api/src/test/java/app/topend/api/StaticShellTest.java`
- **Approach:** per KTD2 and KTD7, on top of the go-live pull request's files, which the wave branch merges in first. Compose: `mongo` (`docker.io/library/mongo:8`, root credentials from `.env.prod`, data on `/srv/topend/mongo:Z`, no `ports:`), `backup` (same image, profile `backup`, `mongodump --gzip` as the `topend` user to `/srv/topend/backups:Z`, seven kept), `api` with `SPRING_MONGODB_URI` for the `topend` user, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `TOPEND_OWNER_SUB`, Swagger and API docs off, `MANAGEMENT_HEALTH_MONGODB_ENABLED=false` removed. `mongo-init.js` creates the `topend` user from `process.env`, never a literal. `deploy.yml` passes `GIT_SHA=${{ github.sha }}` to the image build, stops before replacing the running container when any required secret is empty, writes the secrets into `.env.prod` with mode 600 and keeps its health check on `/actuator/health`. The runbook gains: `/srv/topend` created and `chown -R topend-runner: /srv/topend`; a check in the Oracle console that the boot volume uses Oracle-managed encryption; the backup timer installed with `systemctl --user enable --now topend-backup.timer`; the Google redirect address; a Cloudflare rate-limit rule on `/oauth2/authorization/*` and `/login/oauth2/*`; that Mongo reads its passwords only on first start, and how to change the `topend` password afterwards; a restore drill; and keeping Cloudflare Access on until a step-1 deploy is green and `127.0.0.1:8091/api/me` answers 401 on the VM, then removing it and repeating the check at the public address.
- **Turns:** 40–70.
- **Test scenarios:**
  - `GET /` without a session returns `index.html`; `GET /sw.js` and `GET /manifest.webmanifest` are served.
  - The served `sw.js` holds no unreplaced `@build.commit@` token.
  - `GET /api/me` without a session returns 401 from the full application context.
  - CSRF across the seam: a signed-in `GET /api/me` sets the CSRF cookie; `POST /logout` with that value in the header answers 204; without it, 403.
  - `docker compose -f docker-compose.prod.yml --env-file deployment/env.prod.example config` resolves, publishes no `mongo` port, names `docker.io/library/mongo:8` and mounts both folders under `/srv/topend` with `:Z`.
  - The image built from the repository root contains `static/index.html` and starts with the example environment.
- **Verification:** `(cd api && ./mvnw -B verify)` and the compose check above pass; the production database shall accept only the `topend` user over the compose network (R67).

### U5. Pull-request checks and step-1 records

- **Goal:** every pull request runs the checks on GitHub's runners, and the documents step 1 owes are written.
- **Requirements:** R22, R69, R11
- **Dependencies:** none
- **Files:** `.github/workflows/ci.yml`, `docs/adr/0009-google-sign-in.md`, `STRATEGY.md`, `docs/structurizr/workspace.dsl`, `CLOCKING.md` (`ci_runner` to GitHub-hosted)
- **Approach:** `ci.yml` per the CI policy: `pull_request` with the listed types and no branch filter (so a stacked pull request runs) and `push` to `main`, top-level `permissions: contents: read`, concurrency per ref, an `api` job (Temurin 26, `./mvnw -B verify`, no database service) and a `web` job (Node, `npm ci`, Playwright Chromium, `npx playwright test`), both on `ubuntu-latest` with timeouts, and one `ci-result` aggregate as the required check. ADR 0009 records KTD1, KTD2, KTD4 and KTD7's encryption choice with their scored options. `STRATEGY.md` states decisions 1 and 13. `workspace.dsl` gains the web app, the session sign-in through Google, and MongoDB as a running container. Writes the functional spec's amendment for decisions 4, 6 and 15 (P1, P5, NFR-1's local-first clause, NFR-2, NFR-3, NFR-10, FR-ADD-2; NFR-1's encryption at rest stays).
- **Turns:** 30–55.
- **Test scenarios:**
  - The workflow passes the CI policy lint and has no `self-hosted` job under `pull_request`.
  - This plan's own pull request shows `ci-result` green with both jobs run.
  - `STRATEGY.md` names one article per step and the three measures without "Proposed — owner to confirm".
  - `workspace.dsl` renders (Structurizr CLI `validate`) and no longer says the database is planned.
- **Verification:** the policy lint exits 0, the pull request's `ci-result` is green, and every pull request shall run the project's checks before merge (R22).

## Verification Contract

- Service: `(cd api && ./mvnw -B verify)`, queued through the slot queue, in the background.
- Web: `(cd web && npm ci && npx playwright install chromium && npx playwright test)`.
- Production compose: `docker compose -f docker-compose.prod.yml --env-file deployment/env.prod.example config`.
- CI policy: the workflow plugin's `ci-lint.sh` on `.github/workflows/ci.yml` exits 0.
- Design: D1 and D2 states side by side with their exports at 375, 390 and 1440, in both palettes, in the browser pane.
- Data rule: `git grep` over the diff finds no real email, Google identifier, password or key; test values use `example.com` and invented identifiers (R11).

## Definition of Done

- U1 to U5 meet their Verification lines and the pull request's `ci-result` is green.
- Every R-line of this plan maps to a unit or an Operator steps line, and R20, R64 and R67 are proved by their operator steps after merge.
- Functional spec updated for every behaviour this plan changes.
- The design manifest's `Plan:` line names this plan; any difference from the D1 or D2 export is fixed or recorded as a deviation row.
- No placeholder secret is replaced by a real value in any committed file; `application.yaml` keeps placeholders only.
- No dead-end or experimental code from abandoned approaches is left in the diff.

## Operator steps

Steps 1 to 4 run before the step-1 pull request merges; steps 5 and 6 after its deploy.

1. Go-live on the Oracle machine (pull request 3 and this plan's `deployment/README.md`), before merge: the owner runs the runbook on the machine, including `/srv/topend` and its owner, the boot-volume encryption check, the backup timer and the Cloudflare rate-limit rule; route: the operator, no session connects to the machine. Proves R67 and, with line 5, R20.
2. Google sign-in clients, before merge: the session drives console.cloud.google.com in the browser pane (project; consent screen for an external app with only the `openid`, `email` and `profile` scopes, published "In production" so TopEnd's own refused screen is what strangers see; a "TopEnd" web client with only the redirect `https://<production host>/login/oauth2/code/google`; a separate "TopEnd dev" client with only `http://localhost:8080/login/oauth2/code/google`) and pipes the production client's ID and secret into the GitHub `Production` environment secrets `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` with `gh secret set`, never shown; the owner's part is the Google sign-in. Proves R2 and R12.
3. Owner identifier, before merge: the session reads the owner's Google `sub` once through Google's OAuth 2.0 Playground in the browser pane and pipes it into the `Production` secret `TOPEND_OWNER_SUB`; the owner's part is the Google sign-in. Proves R65.
4. Database passwords, before merge: the session generates the root and `topend` passwords and pipes them into the `Production` secrets `MONGO_ROOT_PASSWORD` and `MONGO_APP_PASSWORD` with `gh secret set`, never shown; route: `gh`. Proves R12 and R67.
5. Production check after the deploy: the session checks in the browser pane that `/actuator/health` answers UP, that `/api/me` answers 401 without a sign-in at the public address once Cloudflare Access is off, and that sign-in works on a laptop; the owner's part is the Google sign-in, then installing the app on the phone, opening it, opening it again offline, and once more after the next deploy. Proves R20, R1 and R78.
6. Step-1 article: the session drafts it in the owner's voice with the article-writing skill from this pull request and the deploy; the owner publishes it on Medium, and the session tags the deployed commit `first-release-step-1`. Proves R64.
