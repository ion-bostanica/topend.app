# Postmortem: a path unit skips the failed service's wait

## Symptom

Found in review, not seen in production: a failing `topend-erase.service` could be started
again at once, over and over, although it sets `RestartSec=60`.

## Root cause

`RestartSec` only delays the restart that `Restart=` makes. `topend-erase.path` watches
`PathExistsGlob`; when the service has failed and the marker is still there, the path unit
starts it itself. `StartLimitIntervalSec=0` removes the limit that would stop the loop.

## Fix

The wait is `ExecStopPost` in the service: 60 seconds unless `$SERVICE_RESULT` is `success`.
The unit has not failed yet while it runs, so neither unit can start the next try. It also
covers failures where `deployment/topend-erase.sh` never ran, such as a compose error, and it
does not count against `TimeoutStartSec`. `TimeoutStopSec` is longer than the wait.

## Lesson

With a path unit on a condition that a failure leaves true, put the wait inside the service.

Enforced by: web/tests/privacy.spec.js
