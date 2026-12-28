package app.topend.api.wearable.application.port.out;

import java.time.LocalDate;

import app.topend.api.wearable.domain.SyncState;
import app.topend.api.wearable.domain.SyncState.StoppedBy;
import app.topend.api.wearable.domain.WatchKey;
import reactor.core.publisher.Mono;

/**
 * The key and the state of the sync. They are no owner record: neither the export nor an erase
 * reaches them by itself (R111). Every change is one write and goes through the sync's gate.
 */
public interface SyncStateStore {

	/** {@link SyncState#NEVER_CONNECTED} when nothing was saved yet. */
	Mono<SyncState> state();

	/** For the sync only; empty when there is no key. */
	Mono<WatchKey> key();

	/** Saves a key with the first day, which also starts a stopped sync. */
	Mono<Void> connect(WatchKey key, LocalDate lastDay, LocalDate firstDay);

	/** Saves another key; a stopped sync stays stopped. */
	Mono<Void> replaceKey(WatchKey key, LocalDate lastDay);

	/** Sets the first day and starts a stopped sync. */
	Mono<Void> start(LocalDate firstDay);

	/** Deletes the key and its last day; the first day and the last sync stay. */
	Mono<Void> deleteKey();

	/** Stops the sync, and deletes the key in the same write when {@code deleteKey} is set. */
	Mono<Void> stop(StoppedBy why, boolean deleteKey);

	Mono<Void> ended(SyncState.End end);

}
