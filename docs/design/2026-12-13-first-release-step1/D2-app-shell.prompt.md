# D2 — App shell and opening screen

## 1. Product & user
TopEnd is a private, single-owner app for one person's whole daily routine: meals and targets,
medication and supplements, sleep and training, goals and habits, AI-written plans. AI proposes,
the owner confirms. The first release is built in seven steps; this is step 1, the foundation, so
the shell is live before any routine part is.

The owner opens it on a phone in the moment (a meal, a dose) and on a laptop to read and plan.

## 2. The screen
The signed-in frame every later screen lives in, plus the screen the app opens on in step 1.
- Arrives: from sign-in (D1), or by opening the installed app while signed in.
- Navigation: a menu that shows only the parts that are built. In step 1 none of the seven
  routine parts is built, so the menu holds only the opening screen and the account area
  (signed-in email, "Sign out"). Design it so it grows to these later entries, in this order,
  without a redesign: Today, Meals, Body & care, Sleep & training, Goals & habits, Plans,
  Dashboards. Phone: bottom bar or compact menu; laptop: side rail. Draw the future entries only
  in a "later steps" preview state, never in the step-1 default.
- Leaves: "Sign out" → D1's signed-out state.

## 3. Content & data
- Opening screen, step 1: no part is built yet, so it greets and says what comes next.
  Heading "Good evening" (by time of day). Body: "TopEnd is set up. Meals and targets come next."
  A quiet progress strip of the seven steps: "Foundation" done, "Meals and targets" next, the
  other five ahead (Medication, supplements and care · Sleep and training · Goals, habits and
  dependencies · Training and day plans · Dashboards).
- Install prompt (when the browser offers install and the app is not installed): "Install TopEnd"
  with "Install" and "Not now". On iPhone Safari, where there is no install prompt, a one-line
  hint: "Share → Add to Home Screen".
- Account area: signed-in email `owner@example.com`; longest realistic
  `alexandra.konstantinopoulou.training@example-mail.co.uk`.
- Unsent captures (placeholder for step 2+; empty in step 1): a block on the opening screen
  titled "Not sent yet" listing items kept on the device, each with what it is and when it was
  made, plus "Send" and "Discard". Sample rows for the preview state:
  "Meal photo · 12:41" and "Typed meal: 'oat bowl with berries and whey' · 08:05".

## 4. States
1. Opening screen, step 1 — default, signed in, nothing built yet.
2. Loading — the shell drawn, content loading (skeleton, short).
3. No connection — the installed app opened offline: the shell shows, with a clear
   "No connection" notice; nothing pretends to load.
4. Service unreachable — online but TopEnd's service does not answer: "TopEnd can't reach its
   server. Try again." with "Try again".
5. Install offered — the install prompt visible.
6. Unsent captures — the "Not sent yet" block with the two sample rows (preview of step 2+).
7. Later steps — the menu with all seven parts, to prove the layout grows (preview only).
8. Account open — the account area showing the email and "Sign out".

## 5. Interactions
- Menu entries go to their screen; in step 1 only the opening screen exists.
- "Install" → the install hand-off (prototype: notice "Installed"); "Not now" hides it.
- "Try again" → loading, then default or the same error.
- "Send" on an unsent row → the row shows sending, then leaves the list; "Discard" asks
  "Discard this capture? It can't be recovered." with "Discard" and "Keep".
- "Sign out" → D1 signed out.
- The no-connection notice clears by itself when the connection returns (prototype: a toggle).

## 6. Design system
The repo has no client code, tokens or components yet: this round creates TopEnd's own look, the
same one as D1. Direction: a modern dark look with its own identity and motion; not a generic
dashboard of cards, not a print or paper look. Plain verbs, sentence case. The kit is the owner's chosen prototype, "TopEnd — app prototype"
(https://claude.ai/artifact/Apixc5Z8FoqKHwtR32iRkp): use its tokens, type and components; they win over the description above.

## 7. Constraints
- Breakpoints: mobile 375 and desktop 1440.
- WCAG AA contrast, visible focus, logical focus order, targets at least 44 px, labels on every
  control and icon-only button.
- Respect reduced-motion. Installed app: respect the phone's safe areas.
- English only for now; allow 30% longer strings.

## 8. Out of scope
The routine parts' own screens (meals, today list, plans, dashboards); settings (step 2); data
export and erase (step 2); notifications (none in this release).

## 9. Deliverable
One kit page, every state above reachable from its state switcher, at each breakpoint.
