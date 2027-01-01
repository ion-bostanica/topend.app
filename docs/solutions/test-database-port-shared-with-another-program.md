# Postmortem: a test database's port was answered by another program

## Symptom

On 2027-01-01 the full api build on a Mac failed with 3 of 1180 tests red, all of
`GoalsOverRecordsTest`: `Timed out while waiting for a server`, after `The reply message length
1347703880 is greater than the maximum message length`. The other test classes with a database passed
in the same run. The container had started, and its log said it was waiting for connections.

## Root cause

1347703880 is the four letters `HTTP` read as a number: a web server answered on `localhost:52749`,
not MongoDB. Docker picks a free port inside its own Linux machine and publishes it on the Mac. macOS
lets a program listen on all addresses of a port while another one already listens on `127.0.0.1` of
it, and sends connections to the second one. That was reproduced with two plain sockets. Which program
held the port in the failed run is not known, and that Docker shared the port this way is inferred.

`MongoContainerConfig` took the container's log line as ready. That line says nothing about who
answers on the published port, so the tests ran against the other program until they timed out.

## Fix

`MongoContainerConfig` also sends the database a `ping` over the published port. When no database
answers, the container is given up and a new one starts on a new port, three times at most.

## Lesson

A test container is ready when it answers on the address the test will use, not when its log says so.

Enforced by: api/src/test/java/app/topend/api/MongoContainerConfigTest.java
