package app.topend.api.data.application.port.out;

import java.time.Instant;

import reactor.core.publisher.Mono;

/** What the copy job on the host left behind about its last copy. */
public interface BackupCopyStatus {

	/** Whether this installation copies its backups at all; a local run does not. */
	boolean copiesAreMade();

	/** When the last copy arrived; empty when none has. */
	Mono<Instant> lastCopy();

}
