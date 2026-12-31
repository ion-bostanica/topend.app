package app.topend.api.dependency.domain;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.TreeSet;

import app.topend.api.dependency.domain.TrackVersion.Action;
import app.topend.api.dependency.domain.TrackVersion.Kind;
import app.topend.api.dependency.domain.TrackVersion.Per;
import app.topend.api.dependency.domain.TrackVersion.Stamp;
import app.topend.api.device.Refused;

/**
 * A track as the form sends it, unchecked; also a change of one, which can leave out the kind and the
 * start. A field that does not belong to the kind is left out, not refused.
 *
 * @param from the moment it is counted from; the minute it is made in when there is none
 */
public record TrackDraft(String kind, String name, String unit, Instant from, List<Double> own, Double max,
		String per) {

	private static final int NAME = 60;

	private static final int UNIT = 20;

	private static final int LONGEST_MILESTONE = 9999;

	private static final Instant EARLIEST = Instant.parse("1900-01-01T00:00:00Z");

	TrackVersion first(Stamp stamp) {
		Instant start = this.from == null ? stamp.savedAt().truncatedTo(ChronoUnit.MINUTES)
				: this.from.truncatedTo(ChronoUnit.MILLIS);
		if (start.isAfter(stamp.savedAt()) || start.isBefore(EARLIEST)) {
			throw new Refused("from");
		}
		return version(oneOf(Kind.values(), this.kind, "kind"), start, stamp);
	}

	/** The kind and the start stay: another one is refused, a missing one is kept. */
	TrackVersion after(TrackVersion latest, Stamp stamp) {
		if (this.kind != null && !this.kind.equals(latest.kind().name())) {
			throw new Refused("kind");
		}
		if (this.from != null && !this.from.truncatedTo(ChronoUnit.MILLIS).equals(latest.from())) {
			throw new Refused("from");
		}
		return version(latest.kind(), latest.from(), stamp);
	}

	private TrackVersion version(Kind checkedKind, Instant start, Stamp stamp) {
		String checkedName = text(this.name, NAME, "name");
		if (checkedName == null) {
			throw new Refused("name");
		}
		boolean stop = checkedKind == Kind.stop;
		return new TrackVersion(stamp.id(), stamp.trackId(), Action.version, checkedKind, checkedName,
				text(this.unit, UNIT, "unit"), start, stop ? milestones() : null, stop ? null : checkedMax(),
				stop ? null : oneOf(Per.values(), this.per, "per"), stamp.author(), stamp.savedAt());
	}

	private List<Integer> milestones() {
		TreeSet<Integer> checked = new TreeSet<>();
		for (Double days : this.own == null ? List.<Double>of() : this.own) {
			if (days == null || !(days >= 1 && days <= LONGEST_MILESTONE) || days != Math.rint(days)
					|| Runs.MILESTONES.contains(days.intValue()) || !checked.add(days.intValue())) {
				throw new Refused("own");
			}
		}
		return List.copyOf(checked);
	}

	private Double checkedMax() {
		if (this.max == null || !(this.max > 0) || !Double.isFinite(this.max)) {
			throw new Refused("max");
		}
		return this.max;
	}

	private static String text(String text, int longest, String code) {
		if (text == null || text.isBlank()) {
			return null;
		}
		if (text.strip().length() > longest) {
			throw new Refused(code);
		}
		return text.strip();
	}

	private static <E extends Enum<E>> E oneOf(E[] values, String name, String code) {
		for (E value : values) {
			if (value.name().equals(name)) {
				return value;
			}
		}
		throw new Refused(code);
	}

}
