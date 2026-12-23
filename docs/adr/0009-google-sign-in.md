# ADR-0009: Google sign-in for the owner, one service address, encrypted database disk

Date: 2026-12-13 · Status: Accepted

## Context
The first release (`docs/plans/2026-12-13-001-feat-first-release-plan.md`) is for the owner
only (decision 1) and signs in with Google directly, admitting only the owner's Google account
(decision 11). It replaces sign-in through Sport Hub's sign-in server, so nothing in TopEnd
depends on Sport Hub at run time and [ADR-0008](0008-standalone-connector-to-sport-hub.md)
stands as written. The app is one installable web app for phone and laptop (decision 4), and the
production database must be encrypted at rest (NFR-1, R67).

Step 1 (`docs/plans/2026-12-13-002-feat-first-release-step1-foundation-plan.md`) settled four
choices. Each option is scored as probability (1–3) × impact (1–3).

## Decision 1 — a server-side session, not a bearer ID token (KTD1)

| Option | Risk |
|---|---|
| 1. The service runs Google's authorization-code sign-in and keeps a server-side session in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie, with a cookie-to-header CSRF token on every state-changing call | 2×1 = 2: the session lives in memory, so each deploy asks the owner to sign in again until step 2 stores sessions. |
| 2. The app holds Google's ID token and sends it as a bearer token to a resource server | 3×2 = 6: the ID token lasts an hour and its silent renewal does not work reliably in an installed iPhone app, so "Your sign-in has ended" would show hourly; a page script can read the token. |

Chosen: option 1, the owner's choice on 2026-12-13. The owner's session has a 30-day idle
timeout and the cookie a 30-day Max-Age, so the installed app stays signed in between uses.
Spring's in-memory store holds at most 10,000 sessions and every anonymous sign-in start takes
one, so a session that has not signed in ends after 10 minutes without use: a flood of sign-in
starts fills the store for minutes, not for a month, and a Cloudflare rate limit on the sign-in
paths answers the rest.

## Decision 2 — the service serves the web app from its own jar (KTD2)

| Option | Risk |
|---|---|
| 1. Maven copies `web/` into the jar's `static` folder; one container answers the app and `/api` at one address behind the existing Cloudflare Tunnel | 1×1 = 1: no cross-origin set-up, one image, one deploy. |
| 2. A Caddy container serves the app in front of the service | 1×2 = 2: one more container to build, run and update. |
| 3. Cloudflare Pages serves the app; the service stays at its own address | 2×2 = 4: two origins, so cross-origin cookies and CORS for the sign-in session. |

Chosen: option 1.

## Decision 3 — the owner check runs twice (KTD4)

| Option | Risk |
|---|---|
| 1. At sign-in, a Google account whose `sub` differs from `topend.owner-sub` fails the sign-in: no session is saved and the browser returns to the refused state. Every `/api` request compares the session's `sub` again | 1×1 = 1: one more comparison per request. |
| 2. Check at sign-in only | 1×3 = 3: a session created any other way would reach the owner's data. |

Chosen: option 1. The service refuses to start when `topend.owner-sub` is empty. It uses
Spring's built-in Google provider, not issuer discovery, so it starts when Google cannot be
reached. Every `/api` request without the owner's session gets 401, never a redirect.

## Decision 4 — encryption at rest for the production database (KTD7)

The production database is a `mongo:8` container in the production compose, with its data on a
bind mount under `/srv/topend` on the VM's disk, no published port, and a `topend` user with
read-write on one database.

| Option | Risk |
|---|---|
| 1. Oracle Cloud encrypts the VM's disk and its backups at rest with Oracle-managed keys | 1×2 = 2: the keys are Oracle's; production restarts unattended. |
| 2. A LUKS volume unlocked by passphrase | 3×2 = 6: production stays down after every Oracle maintenance reboot until the owner unlocks it. |
| 3. A customer-managed key in OCI Vault | 2×1 = 2: one more runbook section for no gain in step 1. |

Amended on 2026-12-23 by [ADR 0019](0019-the-database-and-its-backups-are-encrypted.md): the
database and its backups are encrypted with TopEnd's own key as well.

Chosen: option 1, the owner's choice on 2026-12-13. The go-live runbook checks in the Oracle
console that the boot volume uses Oracle-managed encryption. NFR-1's "separate, stricter key
handling for clinical and dependency data" is not met by this choice; it is revisited when those
records arrive (step 3 and step 5).

## Consequences
- Only the owner's Google account gets past the sign-in, in the app and at the service.
- Open without a session: the shell's static files, the sign-in endpoints (`/oauth2/**`,
  `/login/**`) and `/actuator/health`. Every response carries a Content-Security-Policy that
  allows only TopEnd itself and `https://accounts.google.com`.
- Each deploy signs the owner out until sessions are stored (step 2).
- Moving to Sport Hub's sign-in later is rework (decision 11's accepted cost).
- The C4 model (`docs/architecture/workspace.dsl`) shows the web app, the sign-in through Google
  and MongoDB as a running container.
