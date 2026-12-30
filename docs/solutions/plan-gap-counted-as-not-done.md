# Postmortem: the days between two versions of a plan counted as not done

## Symptom

A supplement had its last day on 6 December and a change that starts it again on
28 December. A habit on it showed the weeks of 7 and 14 December as missed, its
streak fell from 1 to 0, and no reason was named. A goal on it averaged those
days as 0.

## Root cause

`KnownPlan` told goals and habits only the first day of a plan and the last day
of its latest version. The last day of an earlier version was lost, so the days
up to the later version looked like days on which the plan ran and nothing was
due, which count as not done.

## Fix

`KnownPlan` also holds the gaps between its versions. `PlanValues` leaves the
days of a gap out, so they are unknown, and names `planEnded` while today is in
one.

When a summary of a versioned record is handed to another module, check what
each earlier version said, not only the latest.

Enforced by: api/src/test/java/app/topend/api/care/domain/KnownPlanTest.java
