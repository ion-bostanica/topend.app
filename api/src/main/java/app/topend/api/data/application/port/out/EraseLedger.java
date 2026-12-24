package app.topend.api.data.application.port.out;

import java.time.Instant;
import java.util.Set;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** One record per erase, saved before anything moves, so a stopped move is found again (ADR 0020). */
public interface EraseLedger {

	Mono<Void> save(Erase erase);

	Mono<Erase> find(String id);

	/** The erases that are neither undone nor deleted, in no order. */
	Flux<Erase> open();

	/**
	 * Sets the state only where it is one of {@code from}, and answers whether it did. A finished
	 * erase loses its author: it keeps its id, part and times.
	 */
	Mono<Boolean> change(String id, Set<State> from, State to, Instant at);

	enum State {

		erasing, waiting, undoing, undone, deleting, deleted;

		public boolean finished() {
			return this == undone || this == deleted;
		}

	}

	/**
	 * @param erasedAt the instant up to which records belong to this erase
	 * @param deleteAt from when its records may be deleted for good
	 * @param since when it got its state, which is the order in which moves run
	 */
	record Erase(String id, Part part, Instant erasedAt, Instant deleteAt, State state, Instant since,
			String author) {
	}

}
