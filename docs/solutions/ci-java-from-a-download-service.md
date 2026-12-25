# Postmortem: the API tests could not start without Adoptium's download service

## Symptom

On 2026-12-24 the `api` check of pull request #41 went red, and `ci-result` with it. No API test had
run: the job stopped at `actions/setup-java@v4`, whose error was an HTML page, "Adoptium API
temporarily offline".

## Root cause

`actions/setup-java` asks `api.adoptium.net` which Temurin build to install. Adoptium took that
service offline while it investigates a security incident, with no date for its return. The change
under test had no part in it.

## Fix

The `api` job in `.github/workflows/ci.yml` copies its JDK out of the `eclipse-temurin` image on
Docker Hub, the image production is built from. The image is pinned by digest to the copy published
on 2026-10-27, before the incident (Temurin 26.0.2.1+1). `actions/cache` keeps the Maven cache that
`setup-java` gave.

## Limits

- The pin does not move by itself. `api/Dockerfile` follows the `26-jdk` tag, so when production
  gets a newer Java, the digest in `ci.yml` is raised by hand.
- The weekly `.github/workflows/quality.yml` still uses `actions/setup-java`, so its Java steps
  can fail until Adoptium's service is back.

## Lesson

Read which step failed before looking at the diff. When a supplier is offline for a security
incident, take a copy pinned by digest from before it, not another download address.

Enforced by: .github/workflows/ci.yml
