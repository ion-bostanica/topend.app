---
name: Incident
about: Something broke in production. Record what happened; no blame, no names.
title: "Incident: <what users saw>"
labels: []
---

## Impact

<!-- Who was affected and how: which pages or flows, how many users, data at risk or lost. -->

## Start

<!-- When it started (UTC), and when it was first noticed if later. -->

## Detection

<!-- How it was found: alert issue, monitor, user report, a teammate. Link it. -->

## Severity

<!-- Exactly one; triage applies the matching `severity:*` label.
critical — the product is down or data is lost or exposed
high     — a core flow is broken for many users, no workaround
medium   — a flow is degraded or broken with a workaround
low      — cosmetic or limited to a few users -->

- [ ] critical
- [ ] high
- [ ] medium
- [ ] low

## Timeline

<!-- UTC, one line per event: detected, acknowledged, cause found, fix merged, deployed, verified. -->

## Fix PR

<!-- The PR that fixed it, and the deploy run that shipped it. -->

## Follow-ups

<!-- Issues opened to stop it happening again. A critical or high incident also links its
postmortem under docs/solutions/ before the issue is closed. -->
