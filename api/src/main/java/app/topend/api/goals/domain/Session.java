package app.topend.api.goals.domain;

import java.time.Instant;
import java.time.LocalDate;

/**
 * A session the watch did not record, added to one habit, one record per change of it (R141).
 *
 * @param minutes 1 to 600; null for a removal
 * @param both whether the owner keeps it beside a recorded one of the same day
 */
public record Session(String id, String after, String entryId, String habitId, LocalDate date, Integer minutes,
		boolean both, boolean removed, Instant madeAt, String author, Instant savedAt) implements Entry {

	@Override
	public String of() {
		return this.habitId;
	}

}
