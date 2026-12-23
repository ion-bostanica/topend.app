# Postmortem: an AOT cache kept the service from starting

## Symptom

On 2026-12-23 topend.app answered 502 from about 06:17 to 07:25 UTC. The deploy of ba0d13d replaced
the running container, and the new one restarted in a loop. MongoDB was up. The deploy log held no
reason: the runner account cannot read the unit's journal.

## Root cause

The image started Java with `-XX:AOTCache=app.aot`, written by a training run in the image build. On
Temurin 26.0.2.1 (aarch64) the JVM stopped before any of our code ran: `java.lang.InternalError` in
the static initialiser of `ClassLoaders$AppClassLoader`, then "Unexpected exception when loading
aot-linked classes". The same image did so on a laptop, a second training run did not help, and
`-XX:-AOTClassLinking` avoided it. The Dockerfile said that a cache the JVM cannot use is ignored:
that covers a cache that does not match, not one that fails while it loads. The start times behind
the change came from JDK 27 on a laptop, and nothing had started the built image before the deploy.

## Fix

- The rollback was a revert (PR #29).
- The cache is gone. It only shortened a restart; `FirstMealWarmUp` is what makes the first meal fast.
- The image build ends with one start of the service, with the command of `ENTRYPOINT`. The deploy
  builds before it restarts, so a version that cannot start no longer replaces the running one.

## Lesson

Measure a JVM option in the image that ships, not on a laptop's JDK, and start the image before it
replaces a running one.

Enforced by: api/Dockerfile
