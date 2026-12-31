package app.topend.api.dependency.application.port.in;

import java.time.LocalDate;
import java.util.List;

import app.topend.api.dependency.domain.Periods;
import app.topend.api.dependency.domain.Runs;
import app.topend.api.dependency.domain.Track;
import app.topend.api.dependency.domain.TrackDraft;
import app.topend.api.dependency.domain.Use;
import app.topend.api.dependency.domain.UseDraft;
import reactor.core.publisher.Mono;

/**
 * The private tracks and their uses (R46, R144 to R147, R158). The ids come from the device, so a call
 * repeated with the same one saves nothing new. Results are worked out on read (R155).
 */
public interface DependencyUseCase {

	Mono<Tracks> tracks();

	/** Every use of the track that counts, newest first; {@link Unknown} when there is no such track. */
	Mono<List<Use>> uses(String trackId);

	/** What Today may know of the active tracks (R149). */
	Mono<List<Place>> places();

	Mono<Saved> create(String trackId, String versionId, TrackDraft draft, String author);

	Mono<Saved> change(String trackId, String versionId, TrackDraft draft, String author);

	Mono<Saved> end(String trackId, String versionId, String author);

	Mono<Saved> resume(String trackId, String versionId, String author);

	/** Completes also when the track is unknown or was removed before. */
	Mono<Void> remove(String trackId, String versionId, String author);

	/** Logs, changes or removes a use; answers whether the record was there already. */
	Mono<Boolean> use(String trackId, UseDraft draft, String author);

	/** Every track that was not removed, the active ones first, as of the owner's {@code today}. */
	record Tracks(LocalDate today, String zone, List<Counted> tracks) {
	}

	/** Exactly one of the results is there, by the kind of the track. */
	record Counted(Track track, Runs runs, Periods periods) {
	}

	/** @param place its number among the active tracks, from 1 */
	record Place(String id, int place, boolean takesAmount) {
	}

	/** @param repeated the record was there already */
	record Saved(String id, String versionId, boolean repeated) {
	}

	class Unknown extends RuntimeException {

		public Unknown() {
			super("no such track");
		}

	}

}
