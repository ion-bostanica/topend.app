package app.topend.api.dependency.domain;

import java.time.Instant;
import java.util.List;

/**
 * One saved record of a track: a version, its end, its new start or its removal, never changed
 * afterwards (ADR 0017). All but a version hold only their ids, author and time.
 *
 * @param from the moment it is counted from, the same in every version
 * @param own the milestones the owner added, in days; null for a reduction
 * @param max the most the owner wants per {@code per}; null for an abstinence, like {@code per}
 */
public record TrackVersion(String id, String trackId, Action action, Kind kind, String name, String unit,
		Instant from, List<Integer> own, Double max, Per per, String author, Instant savedAt) {

	public enum Action {

		version, end, resume, removal

	}

	/** Abstinence or reduction (R46). */
	public enum Kind {

		stop, cut

	}

	public enum Per {

		day, week

	}

	/** Who saves a record, when, and under which ids. */
	public record Stamp(String id, String trackId, String author, Instant savedAt) {
	}

	static TrackVersion marking(Action action, Stamp stamp) {
		return new TrackVersion(stamp.id(), stamp.trackId(), action, null, null, null, null, null, null, null,
				stamp.author(), stamp.savedAt());
	}

}
