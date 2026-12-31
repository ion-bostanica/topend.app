package app.topend.api.dependency.domain;

import java.time.Instant;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import app.topend.api.dependency.domain.TrackVersion.Action;
import app.topend.api.dependency.domain.TrackVersion.Kind;
import app.topend.api.dependency.domain.TrackVersion.Stamp;
import app.topend.api.device.Refused;

/**
 * A track as its saved records make it.
 *
 * @param versions what it asked, oldest first, at least one; the last one counts
 * @param ended when it was ended, or null while it is active
 */
public record Track(String id, List<TrackVersion> versions, Instant ended) {

	/**
	 * Every track that was not removed: the active ones in the order they were first saved, then the
	 * ended ones, the one ended last first.
	 *
	 * @param saved every record, in the order they were saved
	 */
	public static List<Track> all(List<TrackVersion> saved) {
		Collection<List<TrackVersion>> each = saved.stream()
			.collect(Collectors.groupingBy(TrackVersion::trackId, LinkedHashMap::new, Collectors.toList()))
			.values();
		List<Track> kept = each.stream()
			.filter(records -> records.stream().noneMatch(record -> record.action() == Action.removal))
			.filter(records -> records.stream().anyMatch(record -> record.action() == Action.version))
			.map(Track::of)
			.toList();
		return Stream.concat(kept.stream().filter(Track::active),
				kept.stream().filter(track -> !track.active()).sorted(Comparator.comparing(Track::ended).reversed()))
			.toList();
	}

	/** The track these records are of; refused with {@code gone} when it is unknown, removed or erased. */
	public static Track live(List<TrackVersion> saved) {
		return all(saved).stream().findFirst().orElseThrow(() -> new Refused(Refused.GONE));
	}

	private static Track of(List<TrackVersion> records) {
		TrackVersion last = records.stream()
			.filter(record -> record.action() != Action.version)
			.reduce((earlier, later) -> later)
			.orElse(null);
		return new Track(records.getFirst().trackId(),
				records.stream().filter(record -> record.action() == Action.version).toList(),
				last != null && last.action() == Action.end ? last.savedAt() : null);
	}

	public static TrackVersion first(TrackDraft draft, Stamp stamp) {
		return draft.first(stamp);
	}

	public TrackVersion change(TrackDraft draft, Stamp stamp) {
		requireActive();
		return draft.after(latest(), stamp);
	}

	public TrackVersion ending(Stamp stamp) {
		requireActive();
		return TrackVersion.marking(Action.end, stamp);
	}

	/** Starts it again with the uses it had; the time it was ended counts too (R158). */
	public TrackVersion resuming(Stamp stamp) {
		if (active()) {
			throw new Refused("active");
		}
		return TrackVersion.marking(Action.resume, stamp);
	}

	public TrackVersion removal(Stamp stamp) {
		return TrackVersion.marking(Action.removal, stamp);
	}

	public TrackVersion latest() {
		return this.versions.getLast();
	}

	public Kind kind() {
		return latest().kind();
	}

	public Instant from() {
		return latest().from();
	}

	public boolean takesAmount() {
		return latest().unit() != null;
	}

	public boolean active() {
		return this.ended == null;
	}

	/** An ended track is counted up to its end. */
	public Instant countedTo(Instant now) {
		return active() ? now : this.ended;
	}

	private void requireActive() {
		if (!active()) {
			throw new Refused("ended");
		}
	}

}
