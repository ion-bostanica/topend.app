# Postmortem: a stand-in web server did not always answer

## Symptom

On 2027-01-01 the full api build in CI failed with 1 of 1257 tests red,
`MongoContainerConfigTest.aPortAnsweredByAWebServerIsNotTheDatabase`. It expected
`reply message length 1347703880` and got `MongoSocketReadTimeoutException: Timeout while receiving
message`. The same test passed on a Mac.

## Root cause

The test needs a web server that answers a MongoDB greeting with `HTTP`. It used the JDK's own
`HttpServer`, which refuses a greeting only when its bytes break the server's rules for a request
line, and otherwise waits in silence for the line to end. In the JDK 27 source, a first byte below 32
is refused at once, and so is any control character after it. The first byte of the greeting is the
low byte of its length, and the length depends on the names of the system and the Java build: on the
Mac it was 286 bytes, first byte 30.

In CI, on Java 26 and Linux, the server stayed silent. That the other Java version and the other
length made the difference is inferred; the CI bytes were not recorded. A stand-in that never
answers gives the same error as CI.

`MongoContainerConfig` was right in both cases: it refused the port.

## Fix

The stand-in is a plain socket that sends an HTTP reply to every caller, whatever it was sent.

## Lesson

A stand-in for a misbehaving program must do the misbehaviour itself, not rely on how a real server
happens to treat bytes it was never meant to get.

Enforced by: api/src/test/java/app/topend/api/MongoContainerConfigTest.java
