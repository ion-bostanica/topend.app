package app.topend.api.wearable.domain;

import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.Comparator;

/** Body Battery at the start and at the end of a night; null where the maker has none. */
public record BodyBattery(Integer atBedtime, Integer onWaking) {

	static final Duration NEAR = Duration.ofMinutes(30);

	public record Reading(Instant at, int level) {
	}

	/** Null when neither end of the night has a reading. */
	public static BodyBattery of(Night night, Collection<Reading> readings) {
		Integer atBedtime = nearest(night.start(), readings);
		Integer onWaking = nearest(night.end(), readings);
		return atBedtime == null && onWaking == null ? null : new BodyBattery(atBedtime, onWaking);
	}

	/** The first, with the second where the first has no value; null when neither has one. */
	static BodyBattery filled(BodyBattery first, BodyBattery second) {
		if (first == null || second == null) {
			return first == null ? second : first;
		}
		return new BodyBattery(first.atBedtime == null ? second.atBedtime : first.atBedtime,
				first.onWaking == null ? second.onWaking : first.onWaking);
	}

	private static Integer nearest(Instant moment, Collection<Reading> readings) {
		return readings.stream()
			.filter(reading -> away(reading, moment).compareTo(NEAR) <= 0)
			.min(Comparator.comparing((Reading reading) -> away(reading, moment)).thenComparing(Reading::at))
			.map(Reading::level)
			.orElse(null);
	}

	private static Duration away(Reading reading, Instant moment) {
		return Duration.between(reading.at(), moment).abs();
	}

}
