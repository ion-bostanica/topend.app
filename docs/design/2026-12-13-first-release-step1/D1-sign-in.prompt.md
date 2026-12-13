# D1 — Sign-in flow

## 1. Product & user
TopEnd is a private, single-owner app for one person's whole daily routine: meals and targets,
medication and supplements, sleep and training, goals and habits, AI-written plans. AI proposes,
the owner confirms, and every recommendation cites the records behind it. The first release has
exactly one user, the owner. Nobody else may get in; there is no sign-up.

The job on this screen: get the owner from "app opened" to "inside the app" in one tap, and tell
anyone else, clearly and without drama, that this app is not theirs.

## 2. The screen
The first thing a signed-out person sees, on a phone or a laptop, at the app's one address.
- Arrives: opens the app (installed icon or browser) with no valid sign-in, or after signing out.
- Leaves: taps "Continue with Google", goes to Google's own sign-in page, comes back signed in and
  lands on the app shell (D2). Google's page is not drawn; show a short "Signing you in…" state
  for the return trip.

## 3. Content & data
- Wordmark: "TopEnd". One-line purpose under it: "Your routine, on one timeline."
- Primary button: "Continue with Google" with the Google "G" mark (official colours allowed on the
  mark only).
- Small print: "Private app. Only the owner's Google account can sign in."
- Refusal (account is not the owner's): heading "This TopEnd belongs to someone else", body
  "You signed in as **{email}**. Nothing was saved for this account.", buttons
  "Use another account" (primary) and "Sign out".
  Sample email: `sam.reader@example.com`. Longest realistic value:
  `alexandra.konstantinopoulou.training@example-mail.co.uk` (must wrap or truncate cleanly).
- Unavailable (Google sign-in cannot be reached): heading "Sign-in is unavailable right now",
  body "TopEnd can't reach Google sign-in. Check your connection and try again.", button
  "Try again".
- Service refused the sign-in (token expired or rejected while inside): heading
  "Your sign-in has ended", body "Sign in again to continue.", button "Continue with Google".

## 4. States
1. Signed out — default.
2. Signing in — after tapping the button / on return from Google (button busy, short wait).
3. Refused — signed in with a Google account that is not the owner's.
4. Sign-in unavailable — Google cannot be reached.
5. Sign-in ended — the service refused an expired or invalid sign-in.

## 5. Interactions
- "Continue with Google" → state 2, then (in the prototype) to D2's opening screen.
- "Use another account" → back to state 1 with Google's account chooser implied (state 2 → D2).
- "Sign out" → state 1.
- "Try again" → state 2; in the prototype it may land on state 4 again or on D2.
- No other controls: no email/password fields, no "create account", no "forgot password".

## 6. Design system
The repo has no client code, tokens or components yet: this round creates TopEnd's own look.
Direction: a modern dark look with its own identity and motion; not a generic dashboard, not a
print or paper look. Plain verbs, sentence case. The kit is the owner's chosen prototype, "TopEnd — app prototype"
(https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp): use its tokens, type and components; they win over the description above.

## 7. Constraints
- Breakpoints: mobile 375 and desktop 1440.
- WCAG AA contrast, visible focus, logical focus order (wordmark → button → small print), targets
  at least 44 px, a label on every control.
- English only for now; allow 30% longer strings.
- Respect reduced-motion: any motion has a still alternative.

## 8. Out of scope
Google's own sign-in pages; account settings; data export and erase (step 2); any menu or app
content beyond the hand-off to D2.

## 9. Deliverable
One kit page, every state above reachable from its state switcher, at each breakpoint.
