# Postmortem: anonymous sign-in starts could lock the owner out for 30 days

## Symptom

After 10,000 unauthenticated `GET /oauth2/authorization/google` requests (about 4 s in
process), the owner's next sign-in failed with `Max sessions limit reached: 10000` and kept
failing until the service restarted, up to 30 days later.

## Root cause

`server.reactive.session.timeout` was set to 30 days so that the owner stays signed in (KTD1).
That property is the idle timeout of every WebFlux session, not only the owner's. Each sign-in
start opens an anonymous session to hold the OAuth2 authorization request (state, nonce), and
Spring's `InMemoryWebSessionStore` refuses new sessions once it holds 10,000. With a 30-day
timeout, abandoned sign-in starts stayed in the store for 30 days.

## Fix

- `server.reactive.session.timeout` is now 10 minutes, the default for any session that has
  not signed in, long enough for the round trip to Google.
- `SignInHandlers.successHandler()` sets the authenticated session's max idle time to
  `OWNER_SESSION_IDLE` (30 days) before redirecting to `/`. Refused, cancelled and failed
  sign-ins never reach it, so their sessions keep the 10-minute timeout.
- The cookie's Max-Age stays 30 days; the server-side idle time decides when a session ends.

A flood now fills the store for at most 10 minutes after it stops; a Cloudflare rate limit on
the sign-in paths (ADR 0009) covers a flood that does not stop.

## Lesson

A session timeout set for the signed-in user also applies to every anonymous session that the
framework creates before sign-in. Give the long lifetime only to the authenticated session.

Enforced by: api/src/test/java/app/topend/api/security/SecurityConfigTest.java
