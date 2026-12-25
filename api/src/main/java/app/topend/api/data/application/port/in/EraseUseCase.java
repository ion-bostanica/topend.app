package app.topend.api.data.application.port.in;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.EraseLedger.Erase;
import app.topend.api.data.application.port.out.EraseLedger.State;
import app.topend.api.data.application.port.out.Records.Live;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** An erase takes records away at once and can be undone alone for seven days (R105, R106, ADR 0020). */
public interface EraseUseCase {

	/** Sets the part's records aside. The backups keep them until the erase is deleted for good. */
	Mono<Erased> erase(Part part, String author);

	/** The erases that are neither undone nor deleted, oldest first. */
	Flux<Open> open();

	/** Brings every record of the erase back; what was added since stays. */
	Mono<Progress> undo(String id);

	/** Deletes the erase's records for good, from the backups too, without waiting for the deadline. */
	Mono<Progress> deleteNow(String id);

	/** Finishes what was stopped and deletes the erases whose deadline has passed. */
	Mono<Void> goOn();

	enum Progress {

		done, goesOnByItself

	}

	/** How many records of each kind were set aside so far. */
	record Erased(Erase erase, Map<String, Long> counts, Progress progress) {
	}

	/** An erase that can still end either way, with what is live now in its part. */
	record Open(String id, Part part, Instant erasedAt, Instant deleteAt, State state, Live added) {
	}

	class UnknownErase extends RuntimeException {

		public UnknownErase() {
			super("no such erase");
		}

	}

	/** The erase was deleted for good. */
	class AlreadyDeleted extends RuntimeException {

		public AlreadyDeleted() {
			super("the erase was deleted for good");
		}

	}

	/** The erase is going the other way, or went it. */
	class GoesTheOtherWay extends RuntimeException {

		public GoesTheOtherWay(State state) {
			super("the erase is " + state);
		}

	}

	/** Not every record is set aside yet, so nothing can be deleted for good. */
	class StillErasing extends RuntimeException {

		public StillErasing() {
			super("the erase has not set every record aside yet");
		}

	}

	/** The backups cannot be replaced, so nothing is deleted for good. */
	class BackupsNotReplaced extends RuntimeException {

		public BackupsNotReplaced(Throwable cause) {
			super("backups cannot be replaced", cause);
		}

	}

}
