package app.topend.api.device;

import java.time.Instant;
import java.util.Comparator;
import java.util.stream.Stream;

/** The saved time orders the records of one thing. */
public final class SavedTimes {

	private SavedTimes() {
	}

	/** {@code now}, or just after the last of {@code saved} when that is not before it. */
	public static Instant after(Instant now, Stream<Instant> saved) {
		return saved.max(Comparator.naturalOrder())
			.filter(last -> !now.isAfter(last))
			.map(last -> last.plusMillis(1))
			.orElse(now);
	}

}
