package app.topend.api.data.application.port.out;

import java.time.Instant;

import app.topend.api.data.application.port.out.Records.Kind;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * The single steps that move records between their own collection and the one for erased records.
 * Each step can be repeated, and none of them loses a record when the next one never runs.
 */
public interface ErasedRecords {

	/** The live records saved up to the instant. */
	Flux<Saved> savedUpTo(Instant instant, Kind kind);

	Mono<Void> copyAside(String erase, Kind kind, Saved saved);

	/** Removes the live record unless it was changed since it was read; answers whether it did. */
	Mono<Boolean> removeLive(Kind kind, Saved saved);

	/** The erase's copies. */
	Flux<Saved> aside(String erase, Kind kind);

	/** Makes the record live again; where its id is live already, the one saved later stays. */
	Mono<Void> bringBack(Kind kind, Saved saved);

	Mono<Void> dropCopy(String erase, Kind kind, Saved saved);

	Mono<Long> countAside(String erase, Kind kind);

	Mono<Void> deleteAside(String erase, Kind kind);

	/**
	 * A stored document as it is, read by nobody but the adapter.
	 *
	 * @param savedAt null when the document does not tell
	 */
	record Saved(Object id, Instant savedAt, Object document) {
	}

}
