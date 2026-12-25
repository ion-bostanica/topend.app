package app.topend.api.care.application;

import java.time.Instant;
import java.util.Comparator;
import java.util.stream.Stream;

final class SavedTimes {

	private SavedTimes() {
	}

	/** {@code now}, or just after the last of {@code saved} when that is not before it. */
	static Instant after(Instant now, Stream<Instant> saved) {
		return saved.max(Comparator.naturalOrder())
			.filter(last -> !now.isAfter(last))
			.map(last -> last.plusMillis(1))
			.orElse(now);
	}

}
