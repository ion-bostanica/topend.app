# Postmortem: the first meal after a restart took 9 to 20 s

## Symptom

On 2026-12-23 "one apple" took 9.2 s as the first meal after a restart and 2.5 s right after it. A
one-food photo took 19.7 s as the first proposal after a restart.

## Root cause

The first extraction ran on a cold JVM on a small VM: the AI client, structured output, the tool
loop, the USDA client and image decoding were loaded, linked and compiled, and the first TLS
connections opened, inside the owner's request. The order of the USDA calls, fixed before, was
suspected first; the same meal being fast right after ruled it out. Whether the 7 idle hours added
to it is not known.

## Fix

- `FirstMealWarmUp` runs one extraction and one photo reduction in the background once the
  application is ready. It stores nothing, and a failure leaves the application up.
- The image holds the extracted jar and an AOT cache from a training run in the image build. On a
  laptop with JDK 27 the start took 6.1 to 7.9 s with it and 10.9 to 13.4 s without.
- Each extraction logs its rounds, searches and total in numbers, so the next slow meal shows where
  its time went.

## Lesson

A healthy service is not a warm one. Measure the first call after a restart apart from the rest.

Enforced by: api/src/test/java/app/topend/api/nutrition/adapter/in/startup/FirstMealWarmUpTest.java
