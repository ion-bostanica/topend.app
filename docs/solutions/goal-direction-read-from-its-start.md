# Postmortem: a goal past its target turned around when its deadline moved

## Symptom

A goal to go from 84 to 78 kg stood at 77 kg, "Reached". The owner moved only
its deadline. The goal then wanted to go up to 78 kg and could read "At risk"
or "Stalled". Standing exactly on 78 kg, the change was refused.

## Root cause

A line read its wanted direction from its own start and target. A change starts
a new line where the goal stands now, so past the target the two are the other
way round. The status only showed what the line said.

## Fix

`Goal` reads its lines in order, and a line with the same target takes the
direction of the one before (`Line.after`). A line that starts at or past its
target asks for the target. Nothing is saved for it, so goals saved before are
read right too. `GoalDraft` accepts a start equal to the target when the target
stays.

What a new version inherits has to come from the version before it. Do not work
it out again from values that moved in between.

Enforced by: api/src/test/java/app/topend/api/goals/domain/GoalTest.java
