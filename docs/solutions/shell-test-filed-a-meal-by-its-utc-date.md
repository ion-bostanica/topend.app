# Postmortem: a shell test lost its meal between midnight and 01:00 in Berlin

## Symptom

The test "a meal logged from Today stands under Nutrition after Done" was green
before 23:00 UTC and red from 23:00 UTC on, with no change to the code between
the runs: the meal "Oats" was missing under Nutrition.

## Root cause

The fake service in the test filed a meal under the UTC date of `eatenAt`. The
profile in the test has the zone Europe/Berlin, and the app asks for the Berlin
date. The two dates differ from 00:00 to 01:00 in Berlin, to 02:00 in summer
time. The test used the real clock, so it failed only in that hour.

## Fix

The fake service takes the date of `eatenAt` in the zone of the profile. The
test sets the page clock to 2026-12-22T23:30:00Z, which is 23 December in
Berlin, so every run covers the hour in which the dates differ. The app is not
changed.

A fake service that files records by day uses the zone of the profile, and its
test sets the clock.

Enforced by: web/tests/shell.spec.js
